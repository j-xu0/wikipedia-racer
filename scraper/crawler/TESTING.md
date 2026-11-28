# Testing the crawler and Discord runner

## Prerequisites

1. Make sure you have your `.env` file set up with:
   ```
   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/your-webhook-url
   DISCORD_BOT_TOKEN=your-bot-token-here
   DISCORD_APPLICATION_ID=your-application-id-here
   ```

2. Make sure your Discord bot has the necessary permissions in your server.

## Test Commands

### 1. Test Individual Components

```bash
# Test a single batch
npm run loop -- --db entries.db

# Test stats logging
npm run stats -- --db entries.db

# Test using CLI
npm run cli batch
npm run cli stats
```

### 2. Test the Server

```bash
# Start the server
npm start
```

The server will:
- Start the Discord bot
- Begin running continuous batches
- Listen for Discord commands

### 3. Test Discord Commands

In your Discord channel, try these slash commands:

```
/status          # Check if the server is running
/stats           # Queue a stats run
/stop            # Stop after current batch
/start           # Start continuous batches
```

### 4. Test Graceful Shutdown

While the server is running, press `Ctrl+C` in the terminal. The server should:
- Stop accepting new batches
- Wait for current batch to finish
- Exit cleanly

## Expected Behavior

1. **Continuous Operation**: The server runs `loopNodes.js` batches one after another
2. **Command Queuing**: When `/stats` is received during a batch, it queues the stats run
3. **Batch Completion**: After each batch, Discord webhook sends completion notification
4. **Stats Execution**: Queued stats run executes between batches
5. **Graceful Shutdown**: Server waits for current batch before exiting

## Monitoring

- Check Discord for batch completion notifications
- Monitor console output for batch progress
- Use `/status` command to check server state
- Stats reports are posted to Discord when requested

## Troubleshooting

If the server doesn't start:
- Check that your `.env` file has the correct Discord credentials
- Verify the Discord bot has proper permissions
- Ensure the webhook URL is correct

If batches don't run:
- Check that `entries.db` exists and has data
- Verify the API endpoint (localhost:3001) is accessible
- Check console output for error messages
