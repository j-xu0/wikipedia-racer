const neo4j = require("neo4j-driver");

// URI examples: 'neo4j://localhost', 'neo4j+s://xxx.databases.neo4j.io'
const URI = "neo4j://localhost:7687";
const USER = "neo4j";
const PASSWORD = "";

(async () => {
  let driver;

  try {
    driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));
    const serverInfo = await driver.getServerInfo();
    console.log("Connection established");
    // console.log(serverInfo);
  } catch (err) {
    console.log(`Connection error\n${err}\nCause: ${err.cause}`);
    await driver.close();
    return;
  }

  const res = await driver.executeQuery(
    `MATCH (n:Entry {url: $name})-[:LINKS_TO]->()
        RETURN count(n) as count`,
    { name: "Nul" },
    { database: "neo4j" }
  );

  console.log(res.records[0].get("count"));
  console.log(res.records[0].get("count") === 7);
})();
