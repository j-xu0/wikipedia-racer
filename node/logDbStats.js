// logDbStats.js
// Logs a Discord embed with null rows, total rows, and file size of the DB

const Database = require("better-sqlite3");

const fs = require("fs");
const { formatBytes } = require("./utils/formatBytes.js");
const { formatTime } = require("./utils/timeFormatter.js");
require("dotenv").config();

if (!process.env.DISCORD_WEBHOOK_URL) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

const dbFilePath = "entries.db";
const db = new Database(dbFilePath);
const startTime = performance.now();

const nullRows = db.prepare("SELECT COUNT(*) AS count FROM entries WHERE outlinks IS NULL").get().count;
const totalRows = db.prepare("SELECT COUNT(*) AS count FROM entries").get().count;
let dbSize = 0;
try {
  dbSize = fs.statSync(dbFilePath).size;
} catch {}

db.close();
const endTime = performance.now();

const embed = {
  "title": "DB Stats",
  "color": 3447003,
  "fields": [
    {
      "name": "Null rows",
      "value": `${nullRows}`,
      "inline": true
    },
    {
      "name": "Total rows",
      "value": `${totalRows}`,
      "inline": true
    },
    {
      "name": "DB file size",
      "value": `${formatBytes(dbSize)}`,
      "inline": true
    },
    {
      "name": "Run time",
      "value": `${formatTime(endTime - startTime)} (${Math.round(endTime - startTime)}ms)`,
      "inline": true
    }
  ],
  "timestamp": new Date().toISOString()
};

require("got").post(process.env.DISCORD_WEBHOOK_URL, {
  json: {
    content: null,
    embeds: [embed],
    username: "DB Stats Logger",
    attachments: []
  },
  responseType: "json",
  timeout: { request: 10000 },
  retry: { limit: 2, methods: ["POST"] }
}).catch((error) => {
  console.error("Error sending DB stats message:", error.message);
});
