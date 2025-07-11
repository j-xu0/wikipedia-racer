import { Database } from "bun:sqlite";

// const db = new Database("entries_test.db");
const db = new Database(
  "\\\\100.122.228.36\\sharing\\jx-funny-sideproject\\entries_test.db"
);

// Create the table if it doesn't exist
db.exec(`
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT DEFAULT NULL,
  outlinks TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks_url ON entries (outlinks, url);
`);

db.exec(`
  pragma journal_mode = WAL;
  `);

// const url = `http://127.0.0.1:8787/`;
const url = `http://localhost:3000/`;

const startEntry = "Nul";

const response = await fetch(`${url}?page=${startEntry}`);
if (!response.ok) {
  console.error(`Error fetching ${startEntry}: HTTP status ${response.status}`);
  //   return null;
}
const currEntry = await response.json();
// console.timeEnd(`fetching ${entry}`);
// console.time(`processing ${entry}`);
if (currEntry.outlinks && Array.isArray(currEntry.outlinks)) {
  writeToDb(startEntry, currEntry.outlinks, currEntry.title);
}

function writeToDb(entry: string, outlinks: string[], title: string) {
  // insert row with incrementing id, entry name, and outlinks
  const stmt = db.prepare(
    "INSERT INTO entries (url, title, outlinks) VALUES (?, ?, ?)"
  );
  stmt.run(entry, title, JSON.stringify(outlinks));
  stmt.finalize();

  // create rows for each not already existing outlink
  outlinks.forEach((outlink) => {
    const stmt = db.prepare(
      "INSERT INTO entries (url, outlinks) VALUES (?, ?)"
    );
    stmt.run(outlink, null); // Initialize outlinks as null
    stmt.finalize();
  });
  console.log(`Inserted entry: ${entry} with outlinks: ${outlinks.length}`);
}

db.close();
