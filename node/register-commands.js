const { SlashCommandBuilder, Routes } = require('discord.js');
const { REST } = require('@discordjs/rest');
require('dotenv').config();

// Check for required environment variables
if (!process.env.DISCORD_BOT_TOKEN) {
  console.error("DISCORD_BOT_TOKEN not set in .env file.");
  process.exit(1);
}

if (!process.env.DISCORD_APPLICATION_ID) {
  console.error("DISCORD_APPLICATION_ID not set in .env file.");
  process.exit(1);
}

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

async function registerCommands() {
  try {
    console.log('🔄 Started refreshing application (/) commands.');
    console.log(`📋 Commands to register: ${commands.map(cmd => cmd.name).join(', ')}`);
    console.log(`🤖 Application ID: ${process.env.DISCORD_APPLICATION_ID}`);
    console.log(`🔑 Bot Token: ${process.env.DISCORD_BOT_TOKEN ? '✅ Set' : '❌ Not set'}`);

    const result = await rest.put(
      Routes.applicationCommands(process.env.DISCORD_APPLICATION_ID),
      { body: commands }
    );

    console.log(`✅ Successfully reloaded ${result.length} application (/) commands.`);
    console.log('📝 Registered commands:', result.map(cmd => `/${cmd.name}`).join(', '));
    
    // Test if we can fetch the commands back
    const fetchedCommands = await rest.get(Routes.applicationCommands(process.env.DISCORD_APPLICATION_ID));
    console.log(`🔍 Verified ${fetchedCommands.length} commands are registered on Discord.`);
    
  } catch (error) {
    console.error('❌ Error registering slash commands:', error);
    
    if (error.code === 50001) {
      console.error('🚫 Missing Access - Your bot doesn\'t have permission to register commands');
      console.error('💡 Make sure your bot has the "applications.commands" scope');
    } else if (error.code === 10002) {
      console.error('🔍 Unknown Application - Check your DISCORD_APPLICATION_ID');
      console.error('💡 Go to https://discord.com/developers/applications and copy the Application ID');
    } else if (error.code === 50035) {
      console.error('📝 Invalid Form Body - There\'s an issue with the command structure');
    } else if (error.status === 401) {
      console.error('🔐 Unauthorized - Check your DISCORD_BOT_TOKEN');
    } else {
      console.error('🔧 Full error details:', error);
    }
  }
}

// Run the registration
registerCommands();
