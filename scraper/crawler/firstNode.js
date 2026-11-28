const Database = require("better-sqlite3");
const got = require("got");

const { parseArgs } = require("node:util");

const { values } = parseArgs({
  options: {
    db: { type: "string", default: "entries_test.db" },
    page: { type: "string", default: "Nul" },
  },
});

const db = new Database(values.db);

// Create the table if it doesn't exist
db.exec(`CREATE TABLE IF NOT EXISTS entries (
  url TEXT PRIMARY KEY,
  title TEXT DEFAULT NULL,
  outlinks TEXT DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
`);

db.pragma(`journal_mode = WAL;`);

// const url = `http://127.0.0.1:8787/`;
const url = `http://localhost:3001/`;

const startEntry = encodeURIComponent(values.page);

(async () => {
  const response = await got(`${url}?page=${startEntry}`, { responseType: 'json' });
  const currEntry = response.body;
  // console.timeEnd(`fetching ${entry}`);
  // console.time(`processing ${entry}`);
  if (currEntry.outlinks && Array.isArray(currEntry.outlinks)) {
    writeToDb(startEntry, currEntry.outlinks, currEntry.title);
  }

  db.close();
})();

function writeToDb(entry, outlinks, title) {
  // insert row with incrementing id, entry name, and outlinks
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO entries (url, title, outlinks) VALUES (?, ?, ?)"
  );
  stmt.run(entry, title, JSON.stringify(outlinks));

  // create rows for each not already existing outlink
  outlinks.forEach((outlink) => {
    const stmt = db.prepare(
      "INSERT OR IGNORE INTO entries (url) VALUES (?)"
    );
    stmt.run(outlink);
  });
  db.exec("VACUUM"); // Clean up the database
  db.pragma("optimize"); // Optimize the database
  // auto vacuum is not enabled, so we need to do it manually
  db.pragma("auto_vacuum = 1");
  db.pragma("synchronous = NORMAL"); // Set synchronous mode to NORMAL for better performance

  console.log(`Inserted entry: ${entry} with outlinks: ${outlinks.length}`);
}
