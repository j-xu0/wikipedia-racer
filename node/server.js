const { Client, GatewayIntentBits, SlashCommandBuilder, Routes, EmbedBuilder } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { spawn } = require('child_process');
const path = require('path');
require('dotenv').config();

// Check for required environment variables
if (!process.env.DISCORD_BOT_TOKEN) {
  console.error("DISCORD_BOT_TOKEN not set in .env file.");
  process.exit(1);
}

if (!process.env.DISCORD_WEBHOOK_URL) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

if (!process.env.DISCORD_APPLICATION_ID) {
  console.error("DISCORD_APPLICATION_ID not set in .env file.");
  process.exit(1);
}

class WikiScraperServer {
  constructor() {
    this.client = new Client({
      intents: [GatewayIntentBits.Guilds]
    });
    this.currentBatch = null;
    this.isRunning = false;
    this.logStatsQueued = false;
    this.logStatsRunning = false;
    this.shouldStop = false;

    // Track the interaction/user who called /stop
    this.stopRequestedBy = null;

    this.setupDiscordBot();
    this.setupGracefulShutdown();
  }

  setupDiscordBot() {
    this.client.on('ready', () => {
      console.log(`Discord bot logged in as ${this.client.user.tag}!`);
    });

    this.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isChatInputCommand()) return;

      const { commandName } = interaction;

      try {
        switch (commandName) {
          case 'queue-stats':
            await this.handleStatsCommand(interaction);
            break;
          case 'cancel-stats':
            await this.handleCancelStatsCommand(interaction);
            break;
          case 'stop':
            await this.handleStopCommand(interaction);
            break;
          case 'start':
            await this.handleStartCommand(interaction);
            break;
          case 'status':
            await this.handleStatusCommand(interaction);
            break;
          default:
            if (!interaction.replied && !interaction.deferred) {
              await interaction.reply({ content: 'Unknown command!', flags: 64 }); // 64 is EPHEMERAL flag
            }
        }
      } catch (error) {
        console.error('Error handling slash command:', error);

        // Handle specific Discord API errors
        if (error.code === 10062) {
          console.error('Interaction expired - command took too long to respond');
          return;
        }

        if (error.code === 40060) {
          console.error('Interaction already acknowledged');
          return;
        }

        // Try to respond if we haven't already
        try {
          if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({ content: 'An error occurred while processing your command.', flags: 64 }); // 64 is EPHEMERAL flag
          } else if (interaction.deferred) {
            await interaction.editReply({ content: 'An error occurred while processing your command.' });
          }
        } catch (replyError) {
          console.error('Failed to send error response:', replyError);
        }
      }
    });

    this.client.on('error', (error) => {
      console.error('Discord client error:', error);
    });
  }

  async registerSlashCommands() {
    const commands = [
      new SlashCommandBuilder()
        .setName('queue-stats')
        .setDescription('Queue a database stats run (will execute after current batch finishes)'),
      new SlashCommandBuilder()
        .setName('cancel-stats')
        .setDescription('Cancel a queued stats run'),
      new SlashCommandBuilder()
        .setName('stop')
        .setDescription('Stop the batch processing after current batch finishes'),
      new SlashCommandBuilder()
        .setName('start')
        .setDescription('Start continuous batch processing'),
      new SlashCommandBuilder()
        .setName('status')
        .setDescription('Check current status of the server')
    ].map(command => command.toJSON());

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_BOT_TOKEN);

    try {
      console.log('Started refreshing application (/) commands.');
      console.log(`Registering commands for application ID: ${process.env.DISCORD_APPLICATION_ID}`);

      const result = await rest.put(
        Routes.applicationCommands(process.env.DISCORD_APPLICATION_ID),
        { body: commands }
      );

      console.log(`Successfully reloaded ${result.length} application (/) commands.`);
      console.log('Commands registered:', result.map(cmd => cmd.name).join(', '));
    } catch (error) {
      console.error('Error registering slash commands:', error);
      if (error.code === 50001) {
        console.error('Missing Access - Check your bot permissions and application ID');
      } else if (error.code === 10002) {
        console.error('Unknown Application - Check your DISCORD_APPLICATION_ID');
      }
    }
  }

  setupGracefulShutdown() {
    let shutdownRequested = false;
    const gracefulShutdown = (signal) => {
      if (!shutdownRequested) {
        shutdownRequested = true;
        console.log('\x1b[31;1mGraceful shutdown requested...\x1b[0m');
        this.shouldStop = true;
        // Do NOT kill the current batch, let it finish naturally
        console.log('Waiting for current batch to finish. Press Ctrl+C again to force quit.');
      } else {
        console.log('Force quitting...');
        this.stopCurrentBatch();
        setTimeout(() => {
          process.exit(0);
        }, 1000);
      }
    };
    process.on('SIGINT', gracefulShutdown);
    process.on('SIGTERM', gracefulShutdown);
  }

  async handleStatsCommand(interaction) {
    console.log(`Queue-stats command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.logStatsRunning) {
      await interaction.editReply('⚠️ Stats already running. Please wait.');
      return;
    }

    if (this.isRunning) {
      if (this.logStatsQueued) {
        await interaction.editReply('⚠️ Stats already queued.');
        return;
      }
      this.logStatsQueued = true;
      await interaction.editReply('📊 Stats queued for after current batch.');
    } else {
      await interaction.editReply('📊 Running stats now...');
      this.runLogStats();
    }
  }

  async handleCancelStatsCommand(interaction) {
    console.log(`Cancel-stats command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.logStatsQueued) {
      this.logStatsQueued = false;
      await interaction.editReply('❌ Queued stats run has been cancelled.');
    } else if (this.logStatsRunning) {
      await interaction.editReply('⚠️ Cannot cancel stats that are currently running.');
    } else {
      await interaction.editReply('⚠️ No stats run queued to cancel.');
    }
  }

  async handleStopCommand(interaction) {
    console.log(`Stop command received from ${interaction.user.tag}`);
    console.log(`Current state: isRunning=${this.isRunning}, shouldStop=${this.shouldStop}, currentBatch=${!!this.currentBatch}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.isRunning) {
      this.shouldStop = true;
      this.stopCurrentBatchGracefully();
      // Store the interaction to notify the user after stopping
      this.stopRequestedBy = interaction;
      await interaction.editReply('🛑 Stopping after current batch...');
    } else {
      await interaction.editReply('⚠️ Not currently running.');
    }
  }

  async handleStartCommand(interaction) {
    console.log(`Start command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.isRunning) {
      await interaction.editReply('⚠️ Already running batches.');
    } else {
      this.shouldStop = false;
      this.startBatchLoop();
      await interaction.editReply('▶️ Started batch processing.');
    }
  }

  async handleStatusCommand(interaction) {
    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    // Determine batch processing status
    let batchStatus, batchColor;
    if (this.isRunning) {
      if (this.shouldStop) {
        batchStatus = '🟡 Stopping after current batch';
        batchColor = 0xFFA500; // Orange
      } else {
        batchStatus = '🟢 Running';
        batchColor = 0x00FF00; // Green
      }
    } else {
      batchStatus = '🔴 Stopped';
      batchColor = 0xFF0000; // Red
    }

    // Create embed
    const embed = new EmbedBuilder()
      .setTitle('🤖 Wiki Scraper Status')
      .setColor(batchColor)
      .addFields(
        { name: 'Batch Processing', value: batchStatus, inline: true },
        { name: 'Stats Queue', value: this.logStatsQueued ? '✅ Queued' : '❌ None', inline: true },
        { name: '** **', value: ' ', inline: true }, // Empty field for spacing
        { name: 'Current Batch', value: this.currentBatch ? '🔄 Processing' : '⌛ None', inline: true },
        { name: 'Stats Running', value: this.logStatsRunning ? '🔄 Active' : '⌛ Idle', inline: true },
        { name: '** **', value: ' ', inline: true }, // Empty field for spacing
      )
      .setTimestamp()
      .setFooter({ text: 'Last updated' });

    await interaction.editReply({ embeds: [embed] });
  }

  startBatchLoop() {
    if (this.isRunning) {
      console.log('Batch loop already running');
      return;
    }

    this.isRunning = true;
    console.log('Starting continuous batch processing... (isRunning set to true)');
    this.runNextBatch();
  }

  runNextBatch() {
    if (this.shouldStop) {
      console.log('Stopping batch loop as requested (isRunning set to false)');
      this.isRunning = false;
      // Notify the user who called /stop, if any, and clear
      if (this.stopRequestedBy) {
        try {
          this.stopRequestedBy.followUp({ content: `✅ Batch processing has fully stopped, <@${this.stopRequestedBy.user.id}>.`, allowedMentions: { users: [this.stopRequestedBy.user.id] } });
        } catch (e) {
          console.error('Failed to notify user after stop:', e);
        }
        this.stopRequestedBy = null;
      }
      return;
    }

    console.log('Starting new batch...');

    const loopNodesPath = path.join(__dirname, 'loopNodes.js');
    this.currentBatch = spawn('node', [loopNodesPath], {
      stdio: 'pipe',
      env: { ...process.env, RUN_ONCE: 'true' }
    });

    this.currentBatch.stdout.on('data', (data) => {
      process.stdout.write(data);
    });

    this.currentBatch.stderr.on('data', (data) => {
      process.stderr.write(data);
    });

    this.currentBatch.on('close', (code) => {
      console.log(`Batch process exited with code ${code}`);
      this.currentBatch = null;

      if (this.logStatsQueued) {
        console.log('Running queued stats command...');
        this.logStatsQueued = false;
        // Wait for stats to finish before starting next batch
        this.runLogStats(() => {
          if (!this.shouldStop) {
            setTimeout(() => {
              this.runNextBatch();
            }, 1000);
          } else {
            this.isRunning = false;
            console.log('Batch loop stopped (isRunning set to false)');
          }
        });
        return; // Prevent running next batch twice
      }

      if (!this.shouldStop) {
        setTimeout(() => {
          this.runNextBatch();
        }, 1000);
      } else {
        this.isRunning = false;
        console.log('Batch loop stopped (isRunning set to false)');
      }
    });

    this.currentBatch.on('error', (error) => {
      console.error('Error starting batch process:', error);
      this.currentBatch = null;

      // Only set isRunning to false if we're supposed to stop
      // Otherwise, try to start the next batch after a delay
      if (this.shouldStop) {
        this.isRunning = false;
        console.log('Batch loop stopped due to error');
      } else {
        console.log('Retrying batch after error...');
        setTimeout(() => {
          this.runNextBatch();
        }, 5000); // Wait 5 seconds before retrying
      }
    });
  }

  runLogStats(callback) {
    console.log('Running logDbStats.js...');
    this.logStatsRunning = true;

    const logStatsPath = path.join(__dirname, 'logDbStats.js');
    const statsProcess = spawn('node', [logStatsPath], {
      stdio: 'pipe'
    });

    statsProcess.stdout.on('data', (data) => {
      process.stdout.write(data);
    });

    statsProcess.stderr.on('data', (data) => {
      process.stderr.write(data);
    });

    statsProcess.on('close', (code) => {
      console.log(`Stats process exited with code ${code}`);
      this.logStatsRunning = false;
      // If stopping was requested and not running batches, notify user
      if (this.shouldStop && !this.isRunning && this.stopRequestedBy) {
        try {
          this.stopRequestedBy.followUp({ content: `✅ Batch processing has fully stopped, <@${this.stopRequestedBy.user.id}>.`, allowedMentions: { users: [this.stopRequestedBy.user.id] } });
        } catch (e) {
          console.error('Failed to notify user after stop:', e);
        }
        this.stopRequestedBy = null;
      }
      if (callback) callback();
    });

    statsProcess.on('error', (error) => {
      console.error('Error running stats process:', error);
      this.logStatsRunning = false;
      if (this.shouldStop && !this.isRunning && this.stopRequestedBy) {
        try {
          this.stopRequestedBy.followUp({ content: `✅ Batch processing has fully stopped, <@${this.stopRequestedBy.user.id}>.`, allowedMentions: { users: [this.stopRequestedBy.user.id] } });
        } catch (e) {
          console.error('Failed to notify user after stop:', e);
        }
        this.stopRequestedBy = null;
      }
      if (callback) callback();
    });
  }

  stopCurrentBatch() {
    if (this.currentBatch) {
      console.log('Stopping current batch...');
      // Only send SIGINT if we're doing a force shutdown (like Ctrl+C)
      // For Discord stop commands, let the batch finish naturally
      this.currentBatch.kill('SIGINT');
    }
  }

  stopCurrentBatchGracefully() {
    // For Discord stop commands - don't kill the process, just set the flag
    // The batch will finish naturally and then stop the loop
    console.log('Gracefully stopping after current batch...');
  }

  async start() {
    try {
      await this.client.login(process.env.DISCORD_BOT_TOKEN);
      console.log('Discord bot connected successfully');

      // Register slash commands
      await this.registerSlashCommands();

      // Start the batch loop automatically
      this.startBatchLoop();
    } catch (error) {
      console.error('Error starting Discord bot:', error);
      process.exit(1);
    }
  }
}

// Create and start the server
const server = new WikiScraperServer();
server.start();
