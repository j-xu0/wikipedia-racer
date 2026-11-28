const Database = require("better-sqlite3");
const got = require("got");
const { ensureEntriesSchema } = require("./utils/entriesSchema.js");

const { parseArgs } = require("node:util");

const { values } = parseArgs({
  options: {
    db: { type: "string", default: "entries_test.db" },
    page: { type: "string", default: "Nul" },
  },
});

const db = new Database(values.db);

ensureEntriesSchema(db);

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
    writeToDb(startEntry, currEntry.outlinks, currEntry.title, currEntry.revision_id ?? null, new Date().toISOString());
  }

  db.close();
})();

function writeToDb(entry, outlinks, title, revisionId, fetchedAt) {
  const stmt = db.prepare(
    `INSERT INTO entries (url, title, outlinks, revision_id, last_fetched_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(url) DO UPDATE SET title = excluded.title, outlinks = excluded.outlinks,
       revision_id = excluded.revision_id, last_fetched_at = excluded.last_fetched_at
     WHERE entries.outlinks IS NULL`
  );
  stmt.run(entry, title, JSON.stringify(outlinks), revisionId, fetchedAt);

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
