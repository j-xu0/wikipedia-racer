import { Database } from "bun:sqlite";

const db = new Database("entries.db");

const neo4j = require("neo4j-driver");

// URI examples: 'neo4j://localhost', 'neo4j+s://xxx.databases.neo4j.io'
const URI = "neo4j://localhost:7687";
const USER = "neo4j";
const PASSWORD = "";

let driver;

try {
  driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));
  const serverInfo = await driver.getServerInfo();
  console.log("Connection established");
  // console.log(serverInfo);
} catch (err) {
  if (err instanceof Error) {
    console.log(`Connection error\n${err}\nCause: ${(err as any).cause}`);
  } else {
    console.log(`Connection error\n${JSON.stringify(err)}`);
  }
  if (driver) await driver.close();
  process.exit(1);
}

const BATCH_SIZE = 10;
let offset = 960;

while (true) {
  const nodesArr = (
    db
      .query(
        "SELECT url FROM entries WHERE outlinks IS NOT NULL ORDER BY id LIMIT ? OFFSET ?",
      )
      .all(BATCH_SIZE, offset) as {
      url: string;
    }[]
  ).map((e) => e.url);

  if (nodesArr.length === 0) {
    console.log("No more nodes to process. Exiting loop.");
    break;
  }

  console.log(`Processing batch with OFFSET ${offset}`);

  for (const node of nodesArr) {
    // console.log(node);

    await (async () => {
      // Use the driver to run queries
      // check to make sure mainNode does not already have relationships out
      const res = await driver.executeQuery(
        `MATCH (n:Entry {url: $name})-[:LINKS_TO]->()
          RETURN count(n) as count`,
        { name: node },
        { database: "neo4j" }
      );

      const row = db
        .query(`SELECT outlinks, title FROM entries WHERE url IS ?`)
        .all(node)[0] as { outlinks: string; title: string } | undefined;
      if (!row) {
        console.log(`No entry found for node ${node}. Skipping.`);
        return;
      }
      const { outlinks, title } = row;

      const arr = JSON.parse(outlinks || "[]");
      if (res.records[0].get("count") == arr.length) {
        console.log(`Node ${node} already has all relationships out. Skipping.`);
        return;
      }


    // await driver.executeQuery( // set init node
    //   `MERGE (n:Entry {url: $name})
    //   SET n.title = $title`
    //   ,
    //   { name: node, title: title },
    //   { database: "neo4j" }
    // );

    await driver.executeQuery(
      `MATCH (n:Entry {url: $name})
    SET n.title = $title
    `,
        { name: node, title: title },
        { database: "neo4j" }
      );

      // console.log(`Starting: ${node} has ${arr.length} outlinks`);

      for (const entry of arr) {
        let { records, summary } = await driver.executeQuery(
          `
          MATCH (a:Entry { url: $name })
          MERGE (b:Entry {url: $outlinkName })
          MERGE (a)-[:LINKS_TO {distance:1}]->(b)
      `,
          { name: node, outlinkName: entry },
          { database: "neo4j" }
        );
        // console.log(
        //   `Created ${JSON.stringify(summary.counters.updates())} nodes ` +
        //     `in ${summary.resultAvailableAfter} ms.`
        // );
      }
    })();
  }

  console.log(`Processed batch with OFFSET ${offset}.`);

  offset += BATCH_SIZE;
}

await driver.close();