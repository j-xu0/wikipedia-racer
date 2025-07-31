// logDbStats.js
// Logs a Discord embed with selected stats (null rows, total rows, and/or file size) of the DB

const Database = require("better-sqlite3");
const fs = require("fs");
const { formatBytes, formatTime, commaFormatter } = require("./utils/numFormatters.js");
const { sendWebhook, updateWebhook } = require("./utils/webhookManager.js");
require("dotenv").config();

if (!process.env.DISCORD_WEBHOOK_URL) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

// Parse command line arguments
function parseArgs() {
  const args = process.argv.slice(2);
  let statsToRun = ['null', 'filesize']; // Default to null and filesize
  let dbPath = null; // No default - require explicit argument
  
  const statsIndex = args.indexOf('--stats');
  if (statsIndex !== -1 && statsIndex + 1 < args.length) {
    const statsArg = args[statsIndex + 1];
    statsToRun = statsArg.split(',').map(s => s.trim().toLowerCase());
  }
  
  const dbIndex = args.indexOf('--db');
  if (dbIndex !== -1 && dbIndex + 1 < args.length) {
    dbPath = args[dbIndex + 1];
  }
  
  // Require --db argument when running manually
  if (!dbPath) {
    console.error('Error: Missing required --db argument');
    console.error('Usage: node logDbStats.js --db <database_path> [--stats <stats_options>]');
    console.error('Example: node logDbStats.js --db entries.db --stats null,total,filesize');
    console.error('Available stats options: null, total, filesize (default: null,filesize)');
    process.exit(1);
  }
  
  return {
    includeNull: statsToRun.includes('null'),
    includeTotal: statsToRun.includes('total'),
    includeFilesize: statsToRun.includes('filesize'),
    dbPath: dbPath
  };
}

(async () => {
  const options = parseArgs();
  console.log('Running stats with options:', options);
  
  let webhookMessageId = null;
  const startedTime = new Date();
  
  // Build fields array based on selected options
  let fields = [];
  let fieldIndex = 0;
  
  if (options.includeNull) {
    fields.push({ name: "Null rows", value: "-", inline: true });
  }
  if (options.includeTotal) {
    fields.push({ name: "Total rows", value: "-", inline: true });
  }
  if (options.includeFilesize) {
    fields.push({ name: "DB file size", value: "-", inline: true });
  }
  
  // Always include run time
  fields.push({ name: "Run time", value: "-", inline: false });
  
  // 1. Send initial embed
  let embed = {
    title: "DB Stats (Running...)",
    color: 16776960, // yellow
    fields: fields,
    timestamp: new Date().toISOString(),
    footer: {
      text: `Started: ${startedTime.toLocaleTimeString()} ET`
    }
  };
  
  webhookMessageId = await sendWebhook(process.env.DISCORD_WEBHOOK_URL, embed);

  // 2. Do the DB stats work, updating embed after each field
  const dbFilePath = options.dbPath;
  const db = new Database(dbFilePath);
  const startTime = performance.now();

  let currentFieldIndex = 0;

  // Update Null rows if requested
  if (options.includeNull) {
    const nullRows = db.prepare("SELECT COUNT(*) AS count FROM entries WHERE outlinks IS NULL").get().count;
    embed.fields[currentFieldIndex].value = `${commaFormatter(nullRows)}`;
    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
    }
    currentFieldIndex++;
  }

  // Update Total rows if requested
  if (options.includeTotal) {
    const totalRows = db.prepare("SELECT COUNT(*) AS count FROM entries").get().count;
    embed.fields[currentFieldIndex].value = `${commaFormatter(totalRows)}`;
    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
    }
    currentFieldIndex++;
  }

  // Update DB file size if requested
  if (options.includeFilesize) {
    let dbSize = 0;
    try {
      dbSize = fs.statSync(dbFilePath).size;
      embed.fields[currentFieldIndex].value = `${formatBytes(dbSize)}`;
    } catch {
      embed.fields[currentFieldIndex].value = "Error";
    }
    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
    }
    currentFieldIndex++;
  }

  db.close();
  const endTime = performance.now();

  // Update Run time (always the last field)
  embed.fields[currentFieldIndex].value = `${formatTime(endTime - startTime)} (${Math.round(endTime - startTime)}ms)`;
  embed.title = "DB Stats";
  embed.color = 3447003;
  embed.timestamp = new Date().toISOString();
  embed.footer = {
    text: `Started: ${startedTime.toLocaleTimeString()} ET`
  };
  if (webhookMessageId) {
    await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
  }
})();
