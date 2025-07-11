import { Database } from "bun:sqlite";

const db = new Database("entries.db");

// const url = `http://127.0.0.1:8787/`;
const url = `http://localhost:3000/`;

const startEntry = "Swaziland";

const response = await fetch(`${url}?page=${startEntry}`);
if (!response.ok) {
  console.error(`Error fetching ${startEntry}: HTTP status ${response.status}`);
  //   return null;
}
const currEntry = await response.json();
if (currEntry.outlinks && Array.isArray(currEntry.outlinks)) {
  writeToDb(startEntry, currEntry.outlinks, currEntry.title);
}

function writeToDb(url: string, outlinks: string[], title: string) {
  // insert row with incrementing id, entry name, and outlinks
  const stmt = db.prepare("UPDATE entries SET outlinks = ?, title = ? WHERE url = ?");
  stmt.run(JSON.stringify(outlinks), title, url);
  stmt.finalize();

  // create rows for each not already existing outlink
  const outlinksArr = [];
  outlinks.forEach((outlink) => {
    outlinksArr.push({ $url: outlink });
  });

  const insert = db.prepare(
    `INSERT OR IGNORE INTO entries (url) VALUES ($url)`
  );
  const insertOutlinks = db.transaction((entries) => {
    entries.forEach((outlink) => {
      insert.run(outlink, null); // Initialize outlinks as null
    });
  });
  insertOutlinks(outlinksArr);

  console.log(`Inserted entry: ${url} with outlinks: ${outlinks.length}`);
}

db.close();
