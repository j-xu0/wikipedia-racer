function ensureEntriesSchema(db) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS entries (
        url TEXT PRIMARY KEY,
        title TEXT,
        outlinks TEXT,
        revision_id INTEGER,
        last_fetched_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_entries_outlinks ON entries (outlinks);
    `);

    const columns = new Set(db.pragma("table_info(entries)").map(({ name }) => name));
    if (!columns.has("revision_id")) {
      db.exec("ALTER TABLE entries ADD COLUMN revision_id INTEGER");
    }
    if (!columns.has("last_fetched_at")) {
      db.exec("ALTER TABLE entries ADD COLUMN last_fetched_at TEXT");
    }
  }).immediate();
}

module.exports = { ensureEntriesSchema };
