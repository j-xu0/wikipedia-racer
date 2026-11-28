require('dotenv').config();

if (!process.env.DISCORD_APPLICATION_ID) {
  console.error("DISCORD_APPLICATION_ID not set in .env file.");
  process.exit(1);
}

const applicationId = process.env.DISCORD_APPLICATION_ID;

// Generate bot invite URL with necessary permissions
const permissions = [
  'applications.commands', // For slash commands
  'bot'                   // Basic bot permissions
];

const permissionBits = [
  '2048',    // Send Messages
  '3072',    // Send Messages + Embed Links
  '2147483648' // Use Slash Commands
];

const inviteUrl = `https://discord.com/api/oauth2/authorize?client_id=${applicationId}&permissions=3072&scope=bot%20applications.commands`;

console.log('🔗 Bot Invite URL:');
console.log(inviteUrl);
console.log('\n📋 Required permissions:');
console.log('- Send Messages');
console.log('- Embed Links');
console.log('- Use Slash Commands');
console.log('\n💡 Steps to fix slash commands:');
console.log('1. Use the URL above to re-invite your bot');
console.log('2. Make sure to select both "bot" and "applications.commands" scopes');
console.log('3. Grant the necessary permissions');
console.log('4. Run: npm run register-commands');
console.log('5. Restart your bot with: npm start');
