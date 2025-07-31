const Database = require('better-sqlite3');
require('dotenv').config();
const { sendWebhook, updateWebhook } = require('./utils/webhookManager');
const { commaFormatter } = require('./utils/numFormatters');
const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
let webhookMessageId = null;

// check for DISCORD_WEBHOOK_URL in .env file
if (!webhookUrl) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

// Generate timestamp for backup filename
const now = new Date();
const dateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD format
const backupFilename = `old_entries_${dateStr}.db`;

const old_db = new Database("entries.db");
const new_db = new Database("entries_temp.db");
// enable WAL mode for performance
old_db.pragma('journal_mode = WAL');
old_db.pragma('synchronous = NORMAL');
new_db.pragma('journal_mode = WAL');
new_db.pragma('synchronous = NORMAL');

const BATCH_SIZE = 100_000; // Number of entries to process in each batch

// Setup new database schema from old database
const createTableSQL = old_db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='entries'").pluck().get();
new_db.exec('DROP TABLE IF EXISTS entries;');
new_db.exec(createTableSQL);
// Recreate indices
const indexSQLs = old_db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='entries' AND sql NOT NULL").pluck(true).all();
indexSQLs.forEach(sql => new_db.exec(sql));

// Copy data in batches with webhook updates
(async () => {
  const startTime = new Date();
  // Send initial embed to Discord
  const startEmbed = {
    title: "Manual VACUUM Started",
    description: `Batch size: ${commaFormatter(BATCH_SIZE)}`,
    color: 3447003, // Blue
    fields: [
      { name: "Offset", value: `${commaFormatter(0)}`, inline: true },
      { name: "Rows this batch", value: `-`, inline: true },
      { name: "Status", value: "🟡 Starting copy...", inline: false }
    ],
    timestamp: startTime.toISOString(),
    footer: { text: `Started: ${startTime.toLocaleTimeString()}` }
  };
  webhookMessageId = await sendWebhook(webhookUrl, startEmbed);

  let offset = 0;
  let batchNumber = 0;
  while (true) {
    const rows = old_db.prepare("SELECT * FROM entries LIMIT ? OFFSET ?").all(BATCH_SIZE, offset);
    if (rows.length === 0) break;
    batchNumber++;
    const columns = Object.keys(rows[0]);
    const placeholders = columns.map(() => '?').join(',');
    const insertStmt = new_db.prepare(`INSERT INTO entries (${columns.join(',')}) VALUES (${placeholders})`);
    const copyTransaction = new_db.transaction(batch => {
      for (const row of batch) insertStmt.run(...columns.map(col => row[col]));
    });
    copyTransaction(rows);
    offset += rows.length;
    console.log(`Copied ${rows.length} rows (offset: ${offset})`);
    // Update embed after each batch
    const progressEmbed = {
      title: "Manual VACUUM Progress",
      color: 15844367, // Gold
      fields: [
        { name: "Batch #", value: `${commaFormatter(batchNumber)}`, inline: true },
        { name: "Offset", value: `${commaFormatter(offset)}`, inline: true },
        { name: "Rows this batch", value: `${commaFormatter(rows.length)}`, inline: true },
        { name: "Status", value: "🟢 In progress...", inline: false }
      ],
      timestamp: new Date().toISOString(),
      footer: { text: `Started: ${startTime.toLocaleTimeString()}` }
    };
    await updateWebhook(webhookUrl, webhookMessageId, progressEmbed);
  }

  // Send final embed update
  const doneEmbed = {
    title: "Manual VACUUM Complete",
    color: 3066993, // Green
    fields: [
      { name: "Total batches", value: `${commaFormatter(batchNumber)}`, inline: true },
      { name: "Final offset", value: `${commaFormatter(offset)}`, inline: true },
      { name: "Status", value: "✅ All rows copied", inline: false }
    ],
    timestamp: new Date().toISOString(),
    footer: { text: `Started: ${startTime.toLocaleTimeString()}` }
  };
  await updateWebhook(webhookUrl, webhookMessageId, doneEmbed);

  old_db.close();
  new_db.close();

  // Replace old database with new compacted version
  const fs = require('fs');
  
  // Rename current entries.db to backup filename
  fs.renameSync('entries.db', backupFilename);
  console.log(`Backed up original database to ${backupFilename}`);
  
  // Rename temp database to entries.db
  fs.renameSync('entries_temp.db', 'entries.db');
  console.log('Replaced entries.db with compacted version');

})();

// end of async copy

