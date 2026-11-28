const { Client, GatewayIntentBits, SlashCommandBuilder, Routes, EmbedBuilder } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { spawn } = require('child_process');
const path = require('path');
require('dotenv').config();

// Database configuration - single source of truth for database path
const DB_PATH = 'entries.db';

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
    this.vacuumQueued = false;
    this.vacuumRunning = false;
    this.shouldStop = false;
    this.queuedStatsOptions = ['null', 'filesize']; // Default to null and filesize

    // Track the user and channel who called /stop
    this.stopRequestedUserId = null;
    this.stopRequestedChannelId = null;

    // Track if shutdown was requested via Ctrl+C (vs Discord command)
    this.shutdownRequested = false;

    this.setupDiscordBot();
    this.setupGracefulShutdown();
  }

  setupDiscordBot() {
    this.client.on('ready', () => {
      console.log(`Discord bot logged in as ${this.client.user.tag}!`);
    });

    this.client.on('interactionCreate', async (interaction) => {
      if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        try {
          switch (commandName) {
            case 'queue-stats':
              await this.handleStatsCommand(interaction);
              break;
            case 'cancel-stats':
              await this.handleCancelStatsCommand(interaction);
              break;
            case 'queue-vacuum':
              await this.handleVacuumCommand(interaction);
              break;
            case 'cancel-vacuum':
              await this.handleCancelVacuumCommand(interaction);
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
        .setDescription('Queue a database stats run (will execute after current batch finishes)')
        .addBooleanOption(option =>
          option.setName('include-total')
            .setDescription('Include total rows count in stats (defaults to null + filesize only)')
            .setRequired(false)
        ),
      new SlashCommandBuilder()
        .setName('cancel-stats')
        .setDescription('Cancel a queued stats run'),
      new SlashCommandBuilder()
        .setName('queue-vacuum')
        .setDescription('Queue a fake VACUUM (manual copy to defrag database after current batch finishes)'),
      new SlashCommandBuilder()
        .setName('cancel-vacuum')
        .setDescription('Cancel a queued fake VACUUM run'),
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
        this.shutdownRequested = true; // Mark that Ctrl+C was pressed
        console.log('\x1b[31;1mGraceful shutdown requested...\x1b[0m');
        this.shouldStop = true;
        // Send SIGTERM to current batch to request graceful shutdown
        if (this.currentBatch) {
          console.log('Waiting for current batch to finish gracefully...');
          console.log('Press Ctrl+C again to force quit.');
        } else {
          // No batch running, exit immediately
          console.log('No batch running, shutting down immediately...');
          process.exit(0);
        }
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

    if (this.isRunning && this.logStatsQueued) {
      await interaction.editReply('⚠️ Stats already queued.');
      return;
    }

    // Get the include-total option from the command
    const includeTotal = interaction.options.getBoolean('include-total') || false;
    
    // Build stats array - always include null and filesize, optionally include total
    let selectedStats = ['null', 'filesize'];
    if (includeTotal) {
      selectedStats = ['null', 'total', 'filesize'];
    }

    const statsText = selectedStats.join(', ');
    
    if (this.isRunning) {
      this.logStatsQueued = true;
      this.queuedStatsOptions = selectedStats; // Store the options for later
      await interaction.editReply(`📊 Stats queued for after current batch: ${statsText}`);
    } else {
      await interaction.editReply(`📊 Running stats now: ${statsText}`);
      this.runLogStats(null, selectedStats);
    }
  }

  async handleCancelStatsCommand(interaction) {
    console.log(`Cancel-stats command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.logStatsQueued) {
      this.logStatsQueued = false;
      this.queuedStatsOptions = ['null', 'filesize']; // Reset to default
      await interaction.editReply('❌ Queued stats run has been cancelled.');
    } else if (this.logStatsRunning) {
      await interaction.editReply('⚠️ Cannot cancel stats that are currently running.');
    } else {
      await interaction.editReply('⚠️ No stats run queued to cancel.');
    }
  }

  async handleVacuumCommand(interaction) {
    console.log(`Queue-vacuum command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.vacuumRunning) {
      await interaction.editReply('⚠️ VACUUM already running. Please wait.');
      return;
    }

    if (this.isRunning && this.vacuumQueued) {
      await interaction.editReply('⚠️ VACUUM already queued.');
      return;
    }

    if (this.isRunning) {
      this.vacuumQueued = true;
      await interaction.editReply('🗜️ Fake VACUUM queued for after current batch');
    } else {
      await interaction.editReply('🗜️ Running fake VACUUM now');
      this.runVacuum();
    }
  }

  async handleCancelVacuumCommand(interaction) {
    console.log(`Cancel-vacuum command received from ${interaction.user.tag}`);

    // Acknowledge the interaction immediately to prevent timeout
    await interaction.deferReply();

    if (this.vacuumQueued) {
      this.vacuumQueued = false;
      await interaction.editReply('❌ Queued fake VACUUM run has been cancelled.');
    } else if (this.vacuumRunning) {
      await interaction.editReply('⚠️ Cannot cancel fake VACUUM that is currently running.');
    } else {
      await interaction.editReply('⚠️ No fake VACUUM run queued to cancel.');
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
      // Store user and channel IDs to notify after stopping
      this.stopRequestedUserId = interaction.user.id;
      this.stopRequestedChannelId = interaction.channelId;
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
      if (this.shouldStop) {
        console.log('Start command received while stop pending - cancelling stop request');
        this.shouldStop = false;
        this.stopRequestedUserId = null;
        this.stopRequestedChannelId = null;
        await interaction.editReply('▶️ Cancelled stop request, resuming continuous batch processing.');
      } else {
        await interaction.editReply('⚠️ Already running batches.');
      }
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
        { name: 'Fake VACUUM Queue', value: this.vacuumQueued ? '✅ Queued' : '❌ None', inline: true },
        { name: 'Current Batch', value: this.currentBatch ? '🔄 Processing' : '⌛ None', inline: true },
        { name: 'Stats Running', value: this.logStatsRunning ? '🔄 Active' : '⌛ Idle', inline: true },
        { name: 'Fake VACUUM Running', value: this.vacuumRunning ? '🔄 Active' : '⌛ Idle', inline: true },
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
      this.notifyStopComplete();
      // If shutdown was requested via Ctrl+C, exit the process
      if (this.shutdownRequested) {
        console.log('Exiting process after graceful shutdown...');
        process.exit(0);
      }
      return;
    }

    console.log('Starting new batch...');

    const loopNodesPath = path.join(__dirname, 'loopNodes.js');
    this.currentBatch = spawn('node', [loopNodesPath, '--db', DB_PATH], {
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
        const statsOptions = this.queuedStatsOptions;
        this.queuedStatsOptions = ['null', 'filesize']; // Reset to default
        // Wait for stats to finish before starting next batch
        this.runLogStats(() => {
          if (this.vacuumQueued) {
            console.log('Running queued vacuum command...');
            this.vacuumQueued = false;
            this.runVacuum(() => {
              if (!this.shouldStop) {
                setTimeout(() => {
                  this.runNextBatch();
                }, 1000);
              } else {
                this.isRunning = false;
                console.log('Batch loop stopped (isRunning set to false)');
                this.notifyStopComplete();
                if (this.shutdownRequested) {
                  console.log('Exiting process after graceful shutdown...');
                  process.exit(0);
                }
              }
            });
          } else {
            if (!this.shouldStop) {
              setTimeout(() => {
                this.runNextBatch();
              }, 1000);
            } else {
              this.isRunning = false;
              console.log('Batch loop stopped (isRunning set to false)');
              this.notifyStopComplete();
              if (this.shutdownRequested) {
                console.log('Exiting process after graceful shutdown...');
                process.exit(0);
              }
            }
          }
        }, statsOptions);
        return; // Prevent running next batch twice
      }

      if (this.vacuumQueued) {
        console.log('Running queued vacuum command...');
        this.vacuumQueued = false;
        this.runVacuum(() => {
          if (!this.shouldStop) {
            setTimeout(() => {
              this.runNextBatch();
            }, 1000);
          } else {
            this.isRunning = false;
            console.log('Batch loop stopped (isRunning set to false)');
            this.notifyStopComplete();
            if (this.shutdownRequested) {
              console.log('Exiting process after graceful shutdown...');
              process.exit(0);
            }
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
        // Notify user immediately since no stats are queued
        this.notifyStopComplete();
        // If shutdown was requested via Ctrl+C, exit the process
        if (this.shutdownRequested) {
          console.log('Exiting process after graceful shutdown...');
          process.exit(0);
        }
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
        // Notify user after error stop
        this.notifyStopComplete();
        // If shutdown was requested via Ctrl+C, exit the process
        if (this.shutdownRequested) {
          console.log('Exiting process after graceful shutdown...');
          process.exit(0);
        }
      } else {
        console.log('Retrying batch after error...');
        setTimeout(() => {
          this.runNextBatch();
        }, 5000); // Wait 5 seconds before retrying
      }
    });
  }

  runLogStats(callback, statsOptions = ['null', 'filesize']) {
    console.log(`Running logDbStats.js with options: ${statsOptions.join(', ')}...`);
    this.logStatsRunning = true;

    const logStatsPath = path.join(__dirname, 'logDbStats.js');
    
    // Pass stats options and database path as command line arguments
    const args = [logStatsPath, '--stats', statsOptions.join(','), '--db', DB_PATH];
    
    const statsProcess = spawn('node', args, {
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
      if (this.shouldStop && !this.isRunning) {
        this.notifyStopComplete();
      }
      if (callback) callback();
    });

    statsProcess.on('error', (error) => {
      console.error('Error running stats process:', error);
      this.logStatsRunning = false;
      if (this.shouldStop && !this.isRunning) {
        this.notifyStopComplete();
      }
      if (callback) callback();
    });
  }

  runVacuum(callback) {
    console.log('Running fakeVaccum.js...');
    this.vacuumRunning = true;

    const vacuumPath = path.join(__dirname, 'fakeVaccum.js');
    
    const vacuumProcess = spawn('node', [vacuumPath, '--db', DB_PATH], {
      stdio: 'pipe'
    });

    vacuumProcess.stdout.on('data', (data) => {
      process.stdout.write(data);
    });

    vacuumProcess.stderr.on('data', (data) => {
      process.stderr.write(data);
    });

    vacuumProcess.on('close', (code) => {
      console.log(`VACUUM process exited with code ${code}`);
      this.vacuumRunning = false;
      // If stopping was requested and not running batches, notify user
      if (this.shouldStop && !this.isRunning) {
        this.notifyStopComplete();
      }
      if (callback) callback();
    });

    vacuumProcess.on('error', (error) => {
      console.error('Error running VACUUM process:', error);
      this.vacuumRunning = false;
      if (this.shouldStop && !this.isRunning) {
        this.notifyStopComplete();
      }
      if (callback) callback();
    });
  }

  notifyStopComplete() {
    if (this.stopRequestedUserId && this.stopRequestedChannelId) {
      const channel = this.client.channels.cache.get(this.stopRequestedChannelId);
      if (channel && channel.send) {
        channel.send({
          content: `✅ Batch processing has fully stopped, <@${this.stopRequestedUserId}>.`,
          allowedMentions: { users: [this.stopRequestedUserId] }
        }).catch(e => console.error('Failed to notify user after stop:', e));
      } else {
        console.error('Could not find channel to notify user after stop.');
      }
      this.stopRequestedUserId = null;
      this.stopRequestedChannelId = null;
    }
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
