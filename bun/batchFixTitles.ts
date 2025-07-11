import { Database } from "bun:sqlite";

const db = new Database("entries.db");

// Create the table if it doesn't exist
// db.exec(`CREATE TABLE IF NOT EXISTS entries (
//   id INTEGER PRIMARY KEY AUTOINCREMENT,
//   url TEXT NOT NULL UNIQUE,
//   title TEXT DEFAULT NULL,
//   outlinks TEXT DEFAULT NULL,
// );
// CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
// CREATE INDEX IF NOT EXISTS idx_entries_outlinks_url ON entries (outlinks, url);
// `);

const urlEndpoint = `http://localhost:3000/title`;

const CONCURRENCY_LEVEL = 1500; 

async function processEntry(
  urlValue: string
): Promise<{ entry: string; data: { title: string; outlinks?: any[] } } | null> {
  try {
    const response = await fetch(`${urlEndpoint}?page=${urlValue}`);
    if (!response.ok) {
      if (response.status === 404) {
        console.warn(`Entry ${urlValue} not found (404). Will set "empty" (&0) title.`);
        // Provide a structure that writeToDb can handle for 404s (empty title)
        return { entry: urlValue, data: { title: "&0" } };
      }
      console.error(
        `Error fetching ${urlValue}: HTTP status ${response.status}`
      );
      return null;
    }
    const data = await response.json();
    return { entry: urlValue, data: { title: data.title, outlinks: data.outlinks } };
  } catch (error) {
    console.error(`Error in processEntry for ${urlValue}:`, error);
    return null;
  }
}


while (true) {
  console.log("Fetching entries to update titles...");

  const rowsToProcess = db
    .query(`SELECT url FROM entries WHERE outlinks IS NOT NULL AND title IS NULL LIMIT ${CONCURRENCY_LEVEL}`)
    .all() as { url: string }[];
  
  if (rowsToProcess.length === 0) {
    console.log("No more entries with outlinks and missing titles to process.");
    break;
  }
  console.log(
    `Fetched ${rowsToProcess.length} entries to process.`
  );

  const urlsToFetch = rowsToProcess.map(row => row.url);
  const promises = urlsToFetch.map(urlValue => processEntry(urlValue));

  const results = await Promise.all(promises);

  let updatedCountInBatch = 0;
  for (const result of results) {
    if (result && result.data && typeof result.data.title === 'string') {
      const { entry, data } = result;
      writeToDb(entry, data.title);
      updatedCountInBatch++;
    } else if (result) {
      console.warn(`Skipping update for ${result.entry} due to missing or invalid title in response.`);
    }
  }

  console.log(
    `Batch with ${urlsToFetch.length} URLs (updated ${updatedCountInBatch} titles) processed.`
  );
}

function writeToDb(urlValue: string, title: string) {
  const stmt = db.prepare("UPDATE entries SET title = ? WHERE url = ?");
  try {
    stmt.run(title, urlValue);
  } catch (e: any) {
    if (e.message && e.message.includes("UNIQUE constraint failed")) {
      console.warn(`Could not update title for ${urlValue} to "${title}" due to UNIQUE constraint. It might already exist or be empty.`);
      const errorStmt = db.prepare("UPDATE entries SET title = ? WHERE url = ?");
      try {
        errorStmt.run(`[DUPLICATE_TITLE_ERROR] ${title || "EMPTY_TITLE"}`, urlValue);
      } finally {
        errorStmt.finalize();
      }
    } else {
      console.error(`Error writing title for ${urlValue} to DB:`, e.message);
    }
  } finally {
    stmt.finalize();
  }
}

db.close();