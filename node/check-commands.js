const { Routes } = require('discord.js');
const { REST } = require('@discordjs/rest');
require('dotenv').config();

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_BOT_TOKEN);

async function checkCommands() {
  try {
    console.log('🔍 Fetching registered commands...');
    
    const commands = await rest.get(Routes.applicationCommands(process.env.DISCORD_APPLICATION_ID));
    
    console.log(`📋 Found ${commands.length} registered commands:`);
    commands.forEach(cmd => {
      console.log(`  /${cmd.name} - ${cmd.description}`);
    });
    
    if (commands.length === 0) {
      console.log('❌ No commands found! Registration may have failed.');
    } else {
      console.log('\n✅ Commands are registered with Discord.');
      console.log('💡 If they don\'t show up in Discord:');
      console.log('   1. Wait up to 1 hour for global commands to sync');
      console.log('   2. Try refreshing Discord (Ctrl+R)');
      console.log('   3. Check bot permissions in your server');
      console.log('   4. Make sure bot has "applications.commands" scope');
    }
    
  } catch (error) {
    console.error('❌ Error fetching commands:', error);
  }
}

checkCommands();
