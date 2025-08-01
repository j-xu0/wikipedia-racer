const Database = require("better-sqlite3");
const got = require("got");
const http = require("http");
const https = require("https");

// Use keep-alive agents for connection reuse
const keepAliveHttpAgent = new http.Agent({ keepAlive: true });
const keepAliveHttpsAgent = new https.Agent({ keepAlive: true });
const { formatTime, commaFormatter } = require("./utils/numFormatters.js");
const { sendWebhook, updateWebhook } = require("./utils/webhookManager.js");
require('dotenv').config();

// check for DISCORD_WEBHOOK_URL in .env file
if (!process.env.DISCORD_WEBHOOK_URL) {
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
    console.error('Usage: node loopNodes.js --db <database_path>');
    console.error('Example: node loopNodes.js --db entries.db');
    process.exit(1);
  }
  
  return { dbPath };
}

const options = parseArgs();

// const db = new Database("old.db");
const db = new Database(options.dbPath);
db.pragma("journal_mode = WAL;");
db.pragma("synchronous = NORMAL;");
db.pragma("auto_vacuum = 1;");

// Create the table if it doesn't exist
db.exec(`CREATE TABLE IF NOT EXISTS entries (
  url TEXT PRIMARY KEY,
  title TEXT DEFAULT NULL,
  outlinks TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
`);

// const url = `https://wiki-map-api.jasonx.workers.dev/`;
// const url = `http://127.0.0.1:8787/`;

const url = `http://localhost:3001/`;

const CONCURRENCY_LEVEL = 100; // Number of concurrent fetches per chunk
const DB_BATCH_SIZE = 1000; // Total entries to fetch before writing to DB

const runOnce = process.env.RUN_ONCE === 'true' || true; // Set to true to run the loop once, false to run indefinitely


async function processEntry(entryValue) {
  try {
    const fStart = performance.now();
    const response = await got(`${url}?page=${entryValue}`, { 
      responseType: 'json',
      timeout: {
        request: 30 * 1000 // Lower timeout for faster failover
      },
      retry: {
        limit: 2, // Reduce retries for speed
        methods: ['GET']
      },
      agent: {
        http: keepAliveHttpAgent,
        https: keepAliveHttpsAgent
      },
      decompress: false // Disable decompression if not needed
    });
    const fEnd = performance.now();
    const data = response.body;
    return { entry: entryValue, data, fStart, fEnd };
  } catch (error) {
    if (error.response && error.response.statusCode === 404) {
      console.warn(`Entry ${entryValue} not found (404).`);
      return { entry: entryValue, data: { outlinks: [], title: "&0" }, fStart: performance.now(), fEnd: performance.now() };
    }
    console.error(`Error in processEntry for ${entryValue}:`, error.message);
    return null;
  }
}


let shouldExit = false;
let webhookMessageId = null; // Store the message ID for editing

process.on("SIGINT", () => {
  console.log("\x1b[31;1mGraceful shutdown requested. Will exit after current batch.\x1b[0m");
  shouldExit = true;
  // Don't exit immediately, let the batch finish naturally
});

process.on("SIGTERM", () => {
  console.log("\x1b[31;1mGraceful shutdown requested. Will exit after current batch.\x1b[0m");
  shouldExit = true;
  // Don't exit immediately, let the batch finish naturally
});

(async () => {
  while (true) {
    console.log("Fetching entries to process...");

    const batchStart = performance.now();
    const efStart = performance.now();
    const rowsToProcess = db
      .prepare(`SELECT url FROM entries WHERE outlinks IS NULL LIMIT ${DB_BATCH_SIZE}`)
      .all();
    const efEnd = performance.now();
    console.log(
      `Fetched ${rowsToProcess.length} entries to process in ${Math.round(
        efEnd - efStart
      )}ms`
    );

    if (rowsToProcess.length === 0) {
      console.log("No more entries to process.");
      break;
    }

    // Send initial embed - Stage 1: Started
    const batchStartTime = new Date();
    const initialEmbed = {
      "title": "Batch Started",
      "description": `Processing ${rowsToProcess.length} entries`,
      "color": 16776960, // Yellow
      "fields": [
        {
          "name": "starting node",
          "value": `\`${decodeURIComponent(rowsToProcess[0].url)}\``,
          "inline": true
        },
        {
          "name": "ending node",
          "value": `\`${decodeURIComponent(rowsToProcess[rowsToProcess.length - 1].url)}\``,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db fetch time",
          "value": `${formatTime(efEnd - efStart)} (${Math.round(efEnd - efStart)}ms)`,
          "inline": true
        },
        {
          "name": "http fetch time",
          "value": "-",
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db update time",
          "value": "-",
          "inline": true
        },
        {
          "name": "db insert time",
          "value": "-",
          "inline": true
        },
        {
          "name": "Total time",
          "value": "-",
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${commaFormatter(CONCURRENCY_LEVEL)}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${commaFormatter(DB_BATCH_SIZE)}`,
          "inline": true
        },
        {
          "name": "entries written",
          "value": "-",
          "inline": true
        },
        {
          "name": "new rows inserted",
          "value": "-",
          "inline": true
        },
        {
          "name": "failed outlink inserts",
          "value": "-",
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "Status",
          "value": "🟡 Fetching HTTP data...",
          "inline": false
        }
      ],
      "timestamp": new Date().toISOString(),
      "footer": {
        "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
      }
    };

    webhookMessageId = await sendWebhook(process.env.DISCORD_WEBHOOK_URL, initialEmbed, "DB Stats Logger");

    const entriesToFetch = rowsToProcess.map(
      (row) => row.url
    );

    // Split into chunks to avoid overwhelming the HTTP server
    const fetchChunks = [];
    for (let i = 0; i < entriesToFetch.length; i += CONCURRENCY_LEVEL) {
      fetchChunks.push(entriesToFetch.slice(i, i + CONCURRENCY_LEVEL));
    }

    console.log(`Processing ${fetchChunks.length} chunks of ${CONCURRENCY_LEVEL} entries each...`);

    let allResults = [];
    for (let chunkIndex = 0; chunkIndex < fetchChunks.length; chunkIndex++) {
      const chunk = fetchChunks[chunkIndex];
      console.log(`Processing chunk ${chunkIndex + 1}/${fetchChunks.length} (${chunk.length} entries)...`);

      const promises = chunk.map((entryString) =>
        processEntry(entryString)
      );

      const chunkResults = await Promise.all(promises);
      allResults = allResults.concat(chunkResults);

      // Update progress during HTTP fetching
      const progressEmbed = {
        "title": "Batch In Progress",
        "description": `Processing ${rowsToProcess.length} entries`,
        "color": 16753920, // Orange
        "fields": [
          {
            "name": "starting node",
            "value": `\`${decodeURIComponent(rowsToProcess[0].url)}\``,
            "inline": true
          },
          {
            "name": "ending node",
            "value": `\`${decodeURIComponent(rowsToProcess[rowsToProcess.length - 1].url)}\``,
            "inline": true
          },
          {
            "name": "** **",
            "value": "** **",
            "inline": true
          },
          {
            "name": "db fetch time",
            "value": `${formatTime(efEnd - efStart)} (${Math.round(efEnd - efStart)}ms)`,
            "inline": true
          },
          {
            "name": "http fetch time",
            "value": "-",
            "inline": true
          },
          {
            "name": "** **",
            "value": "** **",
            "inline": true
          },
          {
            "name": "db update time",
            "value": "-",
            "inline": true
          },
          {
            "name": "db insert time",
            "value": "-",
            "inline": true
          },
          {
            "name": "Total time",
            "value": "-",
            "inline": true
          },
          {
            "name": "concurrency",
            "value": `${commaFormatter(CONCURRENCY_LEVEL)}`,
            "inline": true
          },
          {
            "name": "db batch size",
            "value": `${commaFormatter(DB_BATCH_SIZE)}`,
            "inline": true
          },
          {
            "name": "entries written",
            "value": "-",
            "inline": true
          },
          {
            "name": "new rows inserted",
            "value": "-",
            "inline": true
          },
          {
            "name": "failed outlink inserts",
            "value": "-",
            "inline": true
          },
          {
            "name": "** **",
            "value": "** **",
            "inline": true
          },
          {
            "name": "Status",
            "value": `🟠 HTTP Progress: ${chunkIndex + 1}/${fetchChunks.length} chunks`,
            "inline": false
          }
        ],
        "timestamp": new Date().toISOString(),
        "footer": {
          "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
        }
      };

      if (webhookMessageId) {
        await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, progressEmbed, "DB Stats Logger");
      }

      // Small delay between chunks to be nice to the server
      if (chunkIndex < fetchChunks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }

    // Filter and write all results in one large batch
    const validResults = allResults.filter(
      (result) =>
        !!result &&
        result.data &&
        result.data.outlinks &&
        Array.isArray(result.data.outlinks)
    );

    const dbWriteStart = performance.now();

    // Update embed - Stage 3: Writing to database
    const writingEmbed = {
      "title": "Batch Writing to Database",
      "description": `Processing ${rowsToProcess.length} entries`,
      "color": 255, // Blue
      "fields": [
        {
          "name": "starting node",
          "value": `\`${decodeURIComponent(rowsToProcess[0].url)}\``,
          "inline": true
        },
        {
          "name": "ending node",
          "value": `\`${decodeURIComponent(rowsToProcess[rowsToProcess.length - 1].url)}\``,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db fetch time",
          "value": `${formatTime(efEnd - efStart)} (${Math.round(efEnd - efStart)}ms)`,
          "inline": true
        },
        {
          "name": "http fetch time",
          "value": `${formatTime(dbWriteStart - efEnd)} (${Math.round(dbWriteStart - efEnd)}ms)`,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db update time",
          "value": "-",
          "inline": true
        },
        {
          "name": "db insert time",
          "value": "-",
          "inline": true
        },
        {
          "name": "Total time",
          "value": "-",
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${commaFormatter(CONCURRENCY_LEVEL)}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${commaFormatter(DB_BATCH_SIZE)}`,
          "inline": true
        },
        {
          "name": "entries written",
          "value": `${commaFormatter(validResults.length)}`,
          "inline": true
        },
        {
          "name": "new rows inserted",
          "value": "-",
          "inline": true
        },
        {
          "name": "failed outlink inserts",
          "value": "-",
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "Status",
          "value": "🔵 Writing to database...",
          "inline": false
        }
      ],
      "timestamp": new Date().toISOString(),
      "footer": {
        "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
      }
    };

    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, writingEmbed, "DB Stats Logger");
    }

    let newRowsInserted = 0;
    let failedOutlinkInserts = 0;
    let dbUpdateTime = 0;
    let dbInsertTime = 0;
    if (validResults.length > 0) {
      console.log(`Writing ${validResults.length} valid results to database...`);
      const writeResult = batchWriteToDb(validResults.map(({ entry, data }) => ({ entry, data })));
      // Destructure new rows inserted, failed outlink insert count, and timing info
      newRowsInserted = writeResult.newRowsInserted;
      failedOutlinkInserts = writeResult.failedOutlinkInserts;
      dbUpdateTime = writeResult.updateTime;
      dbInsertTime = writeResult.insertTime;
    }

    const batchEnd = performance.now();
    console.log(
      `Batch with size ${rowsToProcess.length} processed in ${Math.round(
        batchEnd - batchStart
      )}ms`
    );

    // Final embed - Stage 4: Completed
    const completedEmbed = {
      "title": "Batch Completed",
      "description": null,
      "color": 65280, // Green
      "fields": [
        {
          "name": "starting node",
          "value": `\`${decodeURIComponent(rowsToProcess[0].url)}\``,
          "inline": true
        },
        {
          "name": "ending node",
          "value": `\`${decodeURIComponent(rowsToProcess[rowsToProcess.length - 1].url)}\``,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db fetch time",
          "value": `${formatTime(efEnd - efStart)} (${Math.round(efEnd - efStart)}ms)`,
          "inline": true
        },
        {
          "name": "http fetch time",
          "value": `${formatTime(dbWriteStart - efEnd)} (${Math.round(dbWriteStart - efEnd)}ms)`,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "db update time",
          "value": `${formatTime(dbUpdateTime)} (${Math.round(dbUpdateTime)}ms)`,
          "inline": true
        },
        {
          "name": "db insert time",
          "value": `${formatTime(dbInsertTime)} (${Math.round(dbInsertTime)}ms)`,
          "inline": true
        },
        {
          "name": "Total time",
          "value": `${formatTime(batchEnd - batchStart)} (${Math.round(batchEnd - batchStart)}ms)`,
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${commaFormatter(CONCURRENCY_LEVEL)}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${commaFormatter(DB_BATCH_SIZE)}`,
          "inline": true
        },
        {
          "name": "entries written",
          "value": `${commaFormatter(validResults.length)}`,
          "inline": true
        },
        {
          "name": "new rows inserted",
          "value": `\`${commaFormatter(newRowsInserted)}\``,
          "inline": true
        },
        {
          "name": "failed outlink inserts",
          "value": `\`${commaFormatter(failedOutlinkInserts)}\``,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "Status",
          "value": "✅ Completed successfully",
          "inline": false
        }
      ],
      "timestamp": new Date().toISOString(),
      "footer": {
        "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
      }
    };

    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, completedEmbed, "DB Stats Logger");
    }

    if (runOnce || shouldExit) {
      break;
    }

    // Reset webhook message ID for next batch
    webhookMessageId = null;
  }

  db.close();
})();


function batchWriteToDb(results) {
  const updateStmt = db.prepare("UPDATE entries SET outlinks = ?, title = ? WHERE url = ?");
  const insertStmt = db.prepare("INSERT OR IGNORE INTO entries (url) VALUES (?)");
  
  // Split updates into smaller batches and skip unchanged rows
  const BATCH_SIZE = 500;
  const updateStart = performance.now();
  for (let i = 0; i < results.length; i += BATCH_SIZE) {
    const batch = results.slice(i, i + BATCH_SIZE);
    const updateTransaction = db.transaction((batchResults) => {
      for (const result of batchResults) {
        const newOutlinks = JSON.stringify(result.data.outlinks);
        updateStmt.run(newOutlinks, result.data.title, result.entry);
      }
    });
    updateTransaction(batch);
  }
  const updateEnd = performance.now();
  
  const uniqueOutlinks = new Set();
  for (const result of results) {
    if (result.data && Array.isArray(result.data.outlinks)) {
      for (const ol of result.data.outlinks) {
        uniqueOutlinks.add(ol);
      }
    }
  }
  let newRowsInserted = 0;
  const totalOutlinks = uniqueOutlinks.size;

  // Insert new outlinks in one transaction
  const insertStart = performance.now();
  const insertTransaction = db.transaction((outlinks) => {
    for (const ol of outlinks) {
      const info = insertStmt.run(ol);
      if (info.changes > 0) newRowsInserted++;
    }
  });
  insertTransaction(uniqueOutlinks);
  const insertEnd = performance.now();

  // Compute failed insertions: attempts minus successes
  const failedOutlinkInserts = totalOutlinks - newRowsInserted;
  return {
    newRowsInserted,
    failedOutlinkInserts,
    updateTime: updateEnd - updateStart,
    insertTime: insertEnd - insertStart
  };
}
