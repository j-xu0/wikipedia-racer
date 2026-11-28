# Node crawler and Discord runner

The crawler runs batches with `loopNodes.js`. The optional Discord runner
starts the next batch automatically and handles status and maintenance commands.

For seeding a database and running a manual batch, see the [scraper guide](../README.md).

## Setup

1. Copy `.env.example` to `.env` and fill in your Discord credentials:
   ```
   cp .env.example .env
   ```

2. Set up your Discord bot:
   - Create a new Discord application and bot at https://discord.com/developers/applications
   - Copy the Application ID and add it to your `.env` file as `DISCORD_APPLICATION_ID`
   - Copy the bot token and add it to your `.env` file as `DISCORD_BOT_TOKEN`
   - Add the bot to your server with the following permissions:
     - Send Messages
     - Use Slash Commands
     - View Channels

3. Set up your Discord webhook:
   - Create a webhook in your Discord channel
   - Copy the webhook URL and add it to your `.env` file as `DISCORD_WEBHOOK_URL`

## Running the Server

Start the server with:
```bash
node server.js
```

The server will automatically start running `loopNodes.js` batches continuously.

## Discord Commands

The bot responds to the following slash commands:

- `/stats` - Queue a `logDbStats.js` run (will execute after current batch finishes)
- `/stop` - Stop the batch processing after current batch finishes
- `/start` - Start continuous batch processing
- `/status` - Check current status of the server

## How It Works

1. The server runs `loopNodes.js` in single-batch mode (`RUN_ONCE=true`)
2. After each batch completes, it immediately starts the next batch
3. When a `/stats` command is received, it queues a stats run
4. The stats run executes after the current batch finishes
5. The server continues with the next batch unless stopped

## Graceful Shutdown

The server handles `SIGINT` (Ctrl+C) and `SIGTERM` signals gracefully:
- It stops accepting new batches
- It waits for the current batch to finish
- It exits cleanly after 5 seconds maximum
