const Database = require("better-sqlite3");
const got = require("got");
const { formatTime } = require("./utils/timeFormatter.js");
require('dotenv').config();

// check for DISCORD_WEBHOOK_URL in .env file
if (!process.env.DISCORD_WEBHOOK_URL) {
  console.error("DISCORD_WEBHOOK_URL not set in .env file.");
  process.exit(1);
}

const db = new Database("entries_test.db");
// const db = new Database("entries.db");
db.pragma("journal_mode = WAL;");
db.pragma("synchronous = NORMAL;");
db.pragma("auto_vacuum = 1;");

// Create the table if it doesn't exist
db.exec(`CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT DEFAULT NULL,
  outlinks TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks_url ON entries (outlinks, url);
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
        request: 30000
      },
      retry: {
        limit: 2,
        methods: ['GET']
      }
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

async function sendOrUpdateWebhook(embedData, isInitial = false) {
  try {
    if (isInitial) {
      // Send initial message
      const response = await got.post(`${process.env.DISCORD_WEBHOOK_URL}?wait=true`, {
        json: {
          "content": null,
          "embeds": [embedData],
          "username": "DB Stats Logger",
          "attachments": []
        },
        responseType: 'json',
        timeout: {
          request: 10000
        },
        retry: {
          limit: 2,
          methods: ['POST']
        }
      });
      
      if (response.body && response.body.id) {
        webhookMessageId = response.body.id;
      }
    } else if (webhookMessageId) {
      // Update existing message
      const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
      const updateUrl = `${webhookUrl}/messages/${webhookMessageId}`;
      
      await got.patch(updateUrl, {
        json: {
          "content": null,
          "embeds": [embedData],
          "username": "DB Stats Logger",
          "attachments": []
        },
        responseType: 'json',
        timeout: {
          request: 10000
        },
        retry: {
          limit: 2,
          methods: ['PATCH']
        }
      });
    }
  } catch (error) {
    console.error("Error sending/updating webhook:", error.message);
  }
}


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
          "name": "db write time",
          "value": "-",
          "inline": true
        },
        {
          "name": "Total time",
          "value": "-",
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${CONCURRENCY_LEVEL}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${DB_BATCH_SIZE}`,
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

    await sendOrUpdateWebhook(initialEmbed, true);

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
            "name": "db write time",
            "value": "-",
            "inline": true
          },
          {
            "name": "Total time",
            "value": "-",
            "inline": true
          },
          {
            "name": "** **",
            "value": "** **",
            "inline": true
          },
          {
            "name": "concurrency",
            "value": `${CONCURRENCY_LEVEL}`,
            "inline": true
          },
          {
            "name": "db batch size",
            "value": `${DB_BATCH_SIZE}`,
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

      await sendOrUpdateWebhook(progressEmbed);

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
          "name": "db write time",
          "value": "-",
          "inline": true
        },
        {
          "name": "Total time",
          "value": "-",
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${CONCURRENCY_LEVEL}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${DB_BATCH_SIZE}`,
          "inline": true
        },
        {
          "name": "entries written",
          "value": `${validResults.length}`,
          "inline": true
        },
        {
          "name": "new rows inserted",
          "value": "-",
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

    await sendOrUpdateWebhook(writingEmbed);

    let newRowsInserted = 0;
    if (validResults.length > 0) {
      console.log(`Writing ${validResults.length} valid results to database...`);
      newRowsInserted = batchWriteToDb(validResults.map(({ entry, data }) => ({ entry, data })));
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
          "name": "db write time",
          "value": `${formatTime(batchEnd - dbWriteStart)} (${Math.round(batchEnd - dbWriteStart)}ms)`,
          "inline": true
        },
        {
          "name": "Total time",
          "value": `${formatTime(batchEnd - batchStart)} (${Math.round(batchEnd - batchStart)}ms)`,
          "inline": true
        },
        {
          "name": "** **",
          "value": "** **",
          "inline": true
        },
        {
          "name": "concurrency",
          "value": `${CONCURRENCY_LEVEL}`,
          "inline": true
        },
        {
          "name": "db batch size",
          "value": `${DB_BATCH_SIZE}`,
          "inline": true
        },
        {
          "name": "entries written",
          "value": `${validResults.length}`,
          "inline": true
        },
        {
          "name": "new rows inserted",
          "value": `${newRowsInserted}`,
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

    await sendOrUpdateWebhook(completedEmbed);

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
  const insertStmt = db.prepare("INSERT OR IGNORE INTO entries (url) VALUES ($url)");
  let newRowsInserted = 0;
  const transaction = db.transaction((batchResults) => {
    for (const result of batchResults) {
      updateStmt.run(JSON.stringify(result.data.outlinks), result.data.title, result.entry);
      for (const ol of result.data.outlinks) {
        const info = insertStmt.run({ url: ol });
        if (info.changes > 0) newRowsInserted++;
      }
    }
  });
  transaction(results);
  return newRowsInserted;
}


// TODO: update entry -> url and add title
//       clean out main_page
