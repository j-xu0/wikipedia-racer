const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/**
 * Checks if a SQLite database file is locked using better-sqlite3.
 * @param {string} dbPath - Path to the SQLite database file.
 * @returns {boolean} - True if locked, false otherwise.
 */
function isSqliteLocked(dbPath) {
  if (!fs.existsSync(dbPath)) {
    console.error('File does not exist:', dbPath);
    return false;
  }
  try {
    // Try to open the database in read-write mode
    const db = new Database(dbPath, { readonly: false });
    // Try a simple query to ensure it's not locked
    db.prepare('PRAGMA schema_version;').get();
    db.close();
    return false;
  } catch (err) {
    // SQLITE_BUSY means the database is locked
    if (err.code === 'SQLITE_BUSY' || (err.message && err.message.includes('database is locked'))) {
      return true;
    } else {
      console.error('Error opening database:', err.message);
      return false;
    }
  }
}

// Example usage:
const dbFile = process.argv[2] || path.join(__dirname, 'entries.db');
const locked = isSqliteLocked(dbFile);
if (locked) {
  console.log(`Database file "${dbFile}" is locked.`);
} else {
  console.log(`Database file "${dbFile}" is not locked.`);
}
