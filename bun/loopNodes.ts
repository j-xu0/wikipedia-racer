import { Database } from "bun:sqlite";

const db = new Database("\\\\100.122.228.36\\sharing\\jx-funny-sideproject\\entries.db");
// const db = new Database("entries.db");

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
const url = `http://localhost:3000/`;

const CONCURRENCY_LEVEL = 10; // Number of concurrent fetches

const runOnce: boolean = false; // Set to true to run the loop once, false to run indefinitely

async function processEntry(
  entryValue: string
): Promise<{ entry: string; data: any; fStart: number; fEnd: number } | null> {
  try {
    const fStart = performance.now();
    const response = await fetch(`${url}?page=${entryValue}`);
    const fEnd = performance.now();
    if (!response.ok) {
      if (response.status === 404) {
        console.warn(`Entry ${entryValue} not found (404).`);
        return { entry: entryValue, data: { outlinks: [], title: "&0" }, fStart, fEnd };
      }
      console.error(
        `Error fetching ${entryValue}: HTTP status ${response.status}`
      );
      return null;
    }
    const data = await response.json();
    return { entry: entryValue, data, fStart, fEnd };
  } catch (error) {
    console.error(`Error in processEntry for ${entryValue}:`, error);
    return null;
  }
}

let shouldExit = false;
process.on("SIGINT", () => {
  console.log("\x1b[31;1mGraceful shutdown requested. Will exit after current batch.\x1b[0m");
  shouldExit = true;
});

while (true) {
  console.log("Fetching entries to process...");
  // if (i++ % 20 === 0) {
  //   console.log(
  //     "total links:   ",
  //     db.query("SELECT COUNT(*) as count FROM entries").all()[0].count
  //   );
  //   console.log(
  //     "outlinks left: ",
  //     db
  //       .query("SELECT COUNT(*) as count FROM entries WHERE outlinks IS NULL")
  //       .all()[0].count
  //   );
  // }

  const batchStart = performance.now();
  const efStart = performance.now();
  const rowsToProcess = db
    .query(`SELECT url FROM entries WHERE outlinks IS NULL LIMIT ${CONCURRENCY_LEVEL}`)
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

  const entriesToFetch = rowsToProcess.map(
    (row) => (row as { url: string }).url
  );
  const promises = entriesToFetch.map((entryString) =>
    processEntry(entryString)
  );

  // console.log(`Fetching batch of ${entriesToFetch.length} entries...`);
  const results = await Promise.all(promises);

  // Replace the for loop with a batch write:
  const validResults = results.filter(
    (result): result is { entry: string; data: any; fStart: number; fEnd: number } =>
      !!result &&
      result.data &&
      result.data.outlinks &&
      Array.isArray(result.data.outlinks)
  );
  if (validResults.length > 0) {
    // Map to only the required properties for batchWriteToDb
    batchWriteToDb(validResults.map(({ entry, data }) => ({ entry, data })));
  }
  const batchEnd = performance.now();
  console.log(
    `Batch with size ${rowsToProcess.length} processed in ${Math.round(
      batchEnd - batchStart
    )}ms`
  );

  if (runOnce || shouldExit) {
    break;
  }
}

function batchWriteToDb(results: { entry: string; data: any }[]) {
  const updateStmt = db.prepare("UPDATE entries SET outlinks = ?, title = ? WHERE url = ?");
  const insertStmt = db.prepare("INSERT OR IGNORE INTO entries (url) VALUES ($url)");

  const transaction = db.transaction((batchResults) => {
    for (const result of batchResults) {
      updateStmt.run(JSON.stringify(result.data.outlinks), result.data.title, result.entry);
      for (const ol of result.data.outlinks) {
        insertStmt.run({ $url: ol });
      }
    }
  });

  try {
    transaction(results);
  } finally {
    updateStmt.finalize();
    insertStmt.finalize();
  }
}

db.close();

// TODO: update entry -> url and add title
//       clean out main_page
