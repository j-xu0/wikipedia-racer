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

// Configuration constants
const CONCURRENCY_LEVEL = 100; // Number of concurrent fetches per chunk
const DB_BATCH_SIZE = 500; // Total entries to fetch before writing to DB
const API_URL = `http://localhost:3000/`;
const runOnce = process.env.RUN_ONCE === 'true' || true;

// Global state
let shouldExit = false;
let webhookMessageId = null;

// ============================================================================
// INITIALIZATION
// ============================================================================

function validateEnvironment() {
  if (!process.env.DISCORD_WEBHOOK_URL) {
    console.error("DISCORD_WEBHOOK_URL not set in .env file.");
    process.exit(1);
  }
}

function parseCommandLineArgs() {
  const args = process.argv.slice(2);
  let dbPath = null;

  const dbIndex = args.indexOf('--db');
  if (dbIndex !== -1 && dbIndex + 1 < args.length) {
    dbPath = args[dbIndex + 1];
  }

  if (!dbPath) {
    console.error('Error: Missing required --db argument');
    console.error('Usage: node loopNodes.js --db <database_path>');
    console.error('Example: node loopNodes.js --db entries.db');
    process.exit(1);
  }

  return { dbPath };
}

function initializeDatabase(dbPath) {
  const db = new Database(dbPath);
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

  return db;
}

function setupGracefulShutdown() {
  const handleShutdown = () => {
    console.log("\x1b[31;1mGraceful shutdown requested. Will exit after current batch.\x1b[0m");
    shouldExit = true;
  };

  process.on("SIGINT", handleShutdown);
  process.on("SIGTERM", handleShutdown);
}

// ============================================================================
// HTTP PROCESSING
// ============================================================================

async function processEntry(entryValue) {
  try {
    const fStart = performance.now();
    const response = await got(`${API_URL}?page=${entryValue}`, {
      responseType: 'json',
      timeout: {
        request: 15000
      },
      retry: {
        limit: 1,
        methods: ['GET']
      },
      agent: {
        http: keepAliveHttpAgent,
        https: keepAliveHttpsAgent
      },
      decompress: false
    });
    const fEnd = performance.now();

    return {
      entry: entryValue,
      data: response.body,
      fStart,
      fEnd
    };
  } catch (error) {
    if (error.response && error.response.statusCode === 404) {
      console.warn(`Entry ${entryValue} not found (404).`);
      return {
        entry: entryValue,
        data: { outlinks: [], title: "&0" },
        fStart: performance.now(),
        fEnd: performance.now()
      };
    }
    console.error(`Error in processEntry for ${entryValue}:`, error.message);
    return null;
  }
}

function createChunks(entries, chunkSize) {
  const chunks = [];
  for (let i = 0; i < entries.length; i += chunkSize) {
    chunks.push(entries.slice(i, i + chunkSize));
  }
  return chunks;
}

function filterValidResults(results) {
  return results.filter(result =>
    result &&
    result.data &&
    result.data.outlinks &&
    Array.isArray(result.data.outlinks)
  );
}

// ============================================================================
// DATABASE OPERATIONS
// ============================================================================

function createStreamingTransaction(db) {
  const updateStmt = db.prepare("UPDATE entries SET outlinks = ?, title = ? WHERE url = ?");
  const insertStmt = db.prepare("INSERT OR IGNORE INTO entries (url) VALUES (?)");

  return db.transaction((resultBatches) => {
    const updateStart = performance.now();

    // Process all update batches
    for (const results of resultBatches.updates) {
      for (const result of results) {
        const newOutlinks = JSON.stringify(result.data.outlinks);
        updateStmt.run(newOutlinks, result.data.title, result.entry);
      }
    }

    const updateEnd = performance.now();

    // Process all insert batches
    const insertStart = performance.now();
    let newRows = 0;
    for (const outlinks of resultBatches.inserts) {
      for (const ol of outlinks) {
        const info = insertStmt.run(ol);
        if (info.changes > 0) newRows++;
      }
    }
    const insertEnd = performance.now();

    return {
      newRowsInserted: newRows,
      updateTime: updateEnd - updateStart,
      insertTime: insertEnd - insertStart
    };
  });
}

function collectUniqueOutlinks(validResults) {
  const uniqueOutlinks = new Set();
  for (const result of validResults) {
    if (result.data && Array.isArray(result.data.outlinks)) {
      for (const ol of result.data.outlinks) {
        uniqueOutlinks.add(ol);
      }
    }
  }
  return uniqueOutlinks;
}

// ============================================================================
// WEBHOOK REPORTING
// ============================================================================

function createInitialEmbed(rowsToProcess, efStart, efEnd, batchStartTime) {
  return {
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
}

function createProgressEmbed(rowsToProcess, efStart, efEnd, batchStart, validResultsWritten,
  updateBatches, chunkIndex, fetchChunks, batchStartTime) {
  return {
    "title": "Batch In Progress (Sequential + Streaming Transaction)",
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
        "value": "sequential",
        "inline": true
      },
      {
        "name": "** **",
        "value": "** **",
        "inline": true
      },
      {
        "name": "db update time",
        "value": "streaming",
        "inline": true
      },
      {
        "name": "db insert time",
        "value": "streaming",
        "inline": true
      },
      {
        "name": "Total time",
        "value": `${formatTime(performance.now() - batchStart)} (${Math.round(performance.now() - batchStart)}ms)`,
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
        "value": `${commaFormatter(validResultsWritten)}`,
        "inline": true
      },
      {
        "name": "batches queued",
        "value": `${commaFormatter(updateBatches.length)}`,
        "inline": true
      },
      {
        "name": "transaction status",
        "value": chunkIndex === 0 ? "started" : "running",
        "inline": true
      },
      {
        "name": "** **",
        "value": "** **",
        "inline": true
      },
      {
        "name": "Status",
        "value": `🟠 Sequential: processing chunk ${chunkIndex + 1}/${fetchChunks.length}`,
        "inline": false
      }
    ],
    "timestamp": new Date().toISOString(),
    "footer": {
      "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
    }
  };
}

function createCompletedEmbed(rowsToProcess, efStart, efEnd, totalDbUpdateTime, totalDbInsertTime,
  batchStart, batchEnd, validResultsWritten, totalNewRowsInserted,
  totalFailedOutlinkInserts, batchStartTime) {
  return {
    "title": "Batch Completed (Sequential + Streaming Transaction)",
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
        "value": "sequential",
        "inline": true
      },
      {
        "name": "** **",
        "value": "** **",
        "inline": true
      },
      {
        "name": "db update time",
        "value": `${formatTime(totalDbUpdateTime)} (${Math.round(totalDbUpdateTime)}ms)`,
        "inline": true
      },
      {
        "name": "db insert time",
        "value": `${formatTime(totalDbInsertTime)} (${Math.round(totalDbInsertTime)}ms)`,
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
        "value": `${commaFormatter(validResultsWritten)}`,
        "inline": true
      },
      {
        "name": "new rows inserted",
        "value": `\`${commaFormatter(totalNewRowsInserted)}\``,
        "inline": true
      },
      {
        "name": "failed outlink inserts",
        "value": `\`${commaFormatter(totalFailedOutlinkInserts)}\``,
        "inline": true
      },
      {
        "name": "** **",
        "value": "** **",
        "inline": true
      },
      {
        "name": "Status",
        "value": "✅ Completed successfully (sequential + streaming)",
        "inline": false
      }
    ],
    "timestamp": new Date().toISOString(),
    "footer": {
      "text": `Started: ${batchStartTime.toLocaleTimeString()} ET`
    }
  };
}

// ============================================================================
// BATCH PROCESSING
// ============================================================================

async function startTransactionInBackground(streamingTransaction, updateBatches, insertBatches) {
  const transactionPromise = (async () => {
    // Wait a bit to let more chunks accumulate
    await new Promise(resolve => setTimeout(resolve, 100));

    if (updateBatches.length > 0 || insertBatches.length > 0) {
      console.log(`Executing streaming transaction with accumulated batches...`);

      const transactionStart = performance.now();
      const writeResult = streamingTransaction({
        updates: updateBatches,
        inserts: insertBatches
      });
      const transactionEnd = performance.now();

      console.log(`Streaming transaction completed in ${Math.round(transactionEnd - transactionStart)}ms`);
      return {
        ...writeResult,
        transactionTime: transactionEnd - transactionStart
      };
    }
    return null;
  })();

  global.currentTransactionPromise = transactionPromise;
}

async function processChunksSequentially(fetchChunks, streamingTransaction, rowsToProcess,
  efStart, efEnd, batchStart, batchStartTime) {
  const updateBatches = [];
  const insertBatches = [];
  let allResults = [];
  let validResultsWritten = 0;

  for (let chunkIndex = 0; chunkIndex < fetchChunks.length; chunkIndex++) {
    const chunk = fetchChunks[chunkIndex];
    console.log(`Processing chunk ${chunkIndex + 1}/${fetchChunks.length} (${chunk.length} entries)...`);

    // Fetch current chunk sequentially
    const promises = chunk.map((entryString) => processEntry(entryString));
    const chunkResults = await Promise.all(promises);

    // Filter valid results
    const validChunkResults = filterValidResults(chunkResults);

    if (validChunkResults.length > 0) {
      console.log(`Queuing chunk ${chunkIndex + 1} (${validChunkResults.length} valid results) for streaming transaction...`);

      // Add to update batch
      updateBatches.push(validChunkResults.map(({ entry, data }) => ({ entry, data })));

      // Collect unique outlinks for insert batch
      const uniqueOutlinks = collectUniqueOutlinks(validChunkResults);
      insertBatches.push(uniqueOutlinks);

      validResultsWritten += validChunkResults.length;

      // Start database transaction after first chunk is ready
      if (chunkIndex === 0 && (updateBatches.length > 0 || insertBatches.length > 0)) {
        console.log(`Starting streaming database transaction after first chunk...`);
        await startTransactionInBackground(streamingTransaction, updateBatches, insertBatches);
      }
    }

    allResults = allResults.concat(chunkResults);

    // Update progress during processing
    const progressEmbed = createProgressEmbed(
      rowsToProcess, efStart, efEnd, batchStart, validResultsWritten,
      updateBatches, chunkIndex, fetchChunks, batchStartTime
    );

    if (webhookMessageId) {
      await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, progressEmbed, "DB Stats Logger");
    }

    // Small delay between chunks to be nice to the server
    if (chunkIndex < fetchChunks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  return {
    updateBatches,
    insertBatches,
    allResults,
    validResultsWritten
  };
}

async function executeOrWaitForTransaction(streamingTransaction, updateBatches, insertBatches) {
  let transactionResult = null;

  if (global.currentTransactionPromise) {
    console.log(`Waiting for streaming transaction to complete...`);
    transactionResult = await global.currentTransactionPromise;
    global.currentTransactionPromise = null;
  } else if (updateBatches.length > 0 || insertBatches.length > 0) {
    // Fallback: execute transaction if it wasn't started earlier
    console.log(`Executing final streaming transaction...`);
    const transactionStart = performance.now();
    transactionResult = streamingTransaction({
      updates: updateBatches,
      inserts: insertBatches
    });
    const transactionEnd = performance.now();
    transactionResult.transactionTime = transactionEnd - transactionStart;
  }

  return transactionResult;
}

function calculateStatistics(transactionResult, insertBatches) {
  const stats = {
    totalNewRowsInserted: 0,
    totalFailedOutlinkInserts: 0,
    totalDbUpdateTime: 0,
    totalDbInsertTime: 0
  };

  if (transactionResult) {
    stats.totalNewRowsInserted = transactionResult.newRowsInserted;
    stats.totalDbUpdateTime = transactionResult.updateTime;
    stats.totalDbInsertTime = transactionResult.insertTime;

    // Calculate failed inserts
    let totalOutlinksAttempted = 0;
    for (const outlinks of insertBatches) {
      totalOutlinksAttempted += outlinks.size;
    }
    stats.totalFailedOutlinkInserts = totalOutlinksAttempted - stats.totalNewRowsInserted;
  }

  return stats;
}

async function processBatch(db) {
  console.log("Fetching entries to process...");

  const batchStart = performance.now();
  const efStart = performance.now();
  const rowsToProcess = db
    .prepare(`SELECT url FROM entries WHERE outlinks IS NULL LIMIT ${DB_BATCH_SIZE}`)
    .all();
  const efEnd = performance.now();

  console.log(`Fetched ${rowsToProcess.length} entries to process in ${Math.round(efEnd - efStart)}ms`);

  if (rowsToProcess.length === 0) {
    console.log("No more entries to process.");
    return false; // No more work to do
  }

  // Send initial webhook
  const batchStartTime = new Date();
  const initialEmbed = createInitialEmbed(rowsToProcess, efStart, efEnd, batchStartTime);
  webhookMessageId = await sendWebhook(process.env.DISCORD_WEBHOOK_URL, initialEmbed, "DB Stats Logger");

  // Prepare data for processing
  const entriesToFetch = rowsToProcess.map(row => row.url);
  const fetchChunks = createChunks(entriesToFetch, CONCURRENCY_LEVEL);

  console.log(`Processing ${fetchChunks.length} chunks of ${CONCURRENCY_LEVEL} entries each...`);

  // Set up streaming transaction
  const streamingTransaction = createStreamingTransaction(db);

  // Process all chunks
  const { updateBatches, insertBatches, allResults, validResultsWritten } =
    await processChunksSequentially(fetchChunks, streamingTransaction, rowsToProcess,
      efStart, efEnd, batchStart, batchStartTime);

  // Wait for transaction to complete
  const transactionResult = await executeOrWaitForTransaction(streamingTransaction, updateBatches, insertBatches);

  // Calculate final statistics
  const stats = calculateStatistics(transactionResult, insertBatches);
  const validResults = filterValidResults(allResults);
  const batchEnd = performance.now();

  console.log(`Batch with size ${rowsToProcess.length} processed in ${Math.round(batchEnd - batchStart)}ms (sequential + streaming transaction)`);

  // Send completion webhook
  const completedEmbed = createCompletedEmbed(
    rowsToProcess, efStart, efEnd, stats.totalDbUpdateTime, stats.totalDbInsertTime,
    batchStart, batchEnd, validResultsWritten, stats.totalNewRowsInserted,
    stats.totalFailedOutlinkInserts, batchStartTime
  );

  if (webhookMessageId) {
    await updateWebhook(process.env.DISCORD_WEBHOOK_URL, webhookMessageId, completedEmbed, "DB Stats Logger");
  }

  return true; // More work available
}

// ============================================================================
// MAIN EXECUTION
// ============================================================================

async function main() {
  // Initialize environment and database
  validateEnvironment();
  setupGracefulShutdown();

  const options = parseCommandLineArgs();
  const db = initializeDatabase(options.dbPath);

  try {
    // Main processing loop
    while (true) {
      const hasMoreWork = await processBatch(db);

      if (!hasMoreWork || runOnce || shouldExit) {
        break;
      }

      // Reset webhook message ID for next batch
      webhookMessageId = null;
    }
  } finally {
    db.close();
  }
}

// ============================================================================
// LEGACY FUNCTION (kept for compatibility)
// ============================================================================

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

// Start the application
main().catch(console.error);
