import { Database } from "bun:sqlite";

const db = new Database("\\\\100.122.228.36\\sharing\\jx-funny-sideproject\\entries.db");

const CONCURRENCY_LEVEL = 100;

const rowsToProcess = db
  .query(
    `SELECT url FROM entries LIMIT ${CONCURRENCY_LEVEL}`
  )
  .all();

console.log(`Processing ${rowsToProcess.length} entries...`);
