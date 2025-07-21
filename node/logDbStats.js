// logDbStats.js
// Logs a Discord embed with null rows, total rows, and file size of the DB

const Database = require("better-sqlite3");
const fs = require("fs");
const { formatBytes, formatTime, commaFormatter } = require("./utils/numFormatters.js");
const { sendWebhook, updateWebhook } = require("./utils/webhookManager.js");
require("dotenv").config();

if (!process.env.DISCORD_WEBHOOK_URL) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

(async () => {
  let webhookMessageId = null;
  const startedTime = new Date();
  
  // 1. Send initial embed
  let embed = {
    title: "DB Stats (Running...)",
    color: 16776960, // yellow
    fields: [
      { name: "Null rows", value: "-", inline: true },
      { name: "Total rows", value: "-", inline: true },
      { name: "DB file size", value: "-", inline: true },
      { name: "Run time", value: "-", inline: true }
    ],
    timestamp: new Date().toISOString(),
    footer: {
      text: `Started: ${startedTime.toLocaleTimeString()} ET`
    }
  };
  
  webhookMessageId = await sendWebhook(process.env.DISCORD_WEBHOOK_URL, embed);

  // 2. Do the DB stats work, updating embed after each field
  const dbFilePath = "entries.db";
  const db = new Database(dbFilePath);
  const startTime = performance.now();

  // Update Null rows
  const nullRows = db.prepare("SELECT COUNT(*) AS count FROM entries WHERE outlinks IS NULL").get().count;
  embed.fields[0].value = `${commaFormatter(nullRows)}`;
  if (webhookMessageId) {
    await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
  }

  // Update Total rows
  const totalRows = db.prepare("SELECT COUNT(*) AS count FROM entries").get().count;
  embed.fields[1].value = `${commaFormatter(totalRows)}`;
  if (webhookMessageId) {
    await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
  }

  // Update DB file size
  let dbSize = 0;
  try {
    dbSize = fs.statSync(dbFilePath).size;
    embed.fields[2].value = `${formatBytes(dbSize)}`;
  } catch {
    embed.fields[2].value = "Error";
  }
  if (webhookMessageId) {
    await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, embed);
  }

  db.close();
  const endTime = performance.now();

  // Update Run time
  embed.fields[3].value = `${formatTime(endTime - startTime)} (${Math.round(endTime - startTime)}ms)`;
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
