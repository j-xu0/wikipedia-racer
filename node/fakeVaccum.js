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

// Parse command line arguments for database path
function parseArgs() {
  const args = process.argv.slice(2);
  let dbPath = null; // No default - require explicit argument
  
  const dbIndex = args.indexOf('--db');
  if (dbIndex !== -1 && dbIndex + 1 < args.length) {
    dbPath = args[dbIndex + 1];
  }
  
  // Require --db argument when running manually
  if (!dbPath) {
    console.error('Error: Missing required --db argument');
    console.error('Usage: node fakeVaccum.js --db <database_path>');
    console.error('Example: node fakeVaccum.js --db entries.db');
    process.exit(1);
  }
  
  return { dbPath };
}

const options = parseArgs();
const dbPath = options.dbPath;

// Generate timestamp for backup filename
const now = new Date();
const dateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD format
const dbBaseName = dbPath.replace('.db', '');
const backupFilename = `old_${dbBaseName}_${dateStr}.db`;
const tempDbPath = `${dbBaseName}_temp.db`;

const old_db = new Database(dbPath);
const new_db = new Database(tempDbPath);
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
  
  // Rename current database to backup filename
  fs.renameSync(dbPath, backupFilename);
  console.log(`Backed up original database to ${backupFilename}`);
  
  // Rename temp database to original database name
  fs.renameSync(tempDbPath, dbPath);
  console.log(`Replaced ${dbPath} with compacted version`);

})();

// end of async copy

