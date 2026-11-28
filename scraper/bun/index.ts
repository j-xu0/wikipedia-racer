const neo4j = require("neo4j-driver");

// URI examples: 'neo4j://localhost', 'neo4j+s://xxx.databases.neo4j.io'
const URI = "neo4j://localhost:7687";
const USER = "neo4j";
const PASSWORD = "";

async function getPath(
  startingEntry: string,
  endingEntry: string
): Promise<{ time: number; paths: string[][] } | string[][]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const t1 = performance.now();
  const res = await driver.executeQuery(
    `
    MATCH p = ALL SHORTEST (start:Entry)-[:LINKS_TO]->+(end:Entry)
    WHERE start.title = "${startingEntry}" AND end.title = "${endingEntry}"
    RETURN [n in nodes(p) | {title: n.title, url: n.url}] AS paths
    LIMIT 1
        `
  );
  const t2 = performance.now();

  if (res.records.length === 0) {
    // console.log(`No path found from ${startingEntry} to ${endingEntry}`);
    await driver.close();
    return [];
  } else {
    // console.log(`Found path from ${startingEntry} to ${endingEntry}`);
    await driver.close();

    return {
      time: Math.round(t2 - t1),
      paths: res.records.map((record) => record.get("paths")),
    };
  }
}

async function getStartingNodes(
  limit: number,
  query?: string
): Promise<string[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(`
    MATCH (n)-[:LINKS_TO]->()
    ${query ? `WHERE toLower(n.title) CONTAINS toLower("${query}")` : ""}
    RETURN DISTINCT n.title as entries
    ${limit === 0 ? "" : `LIMIT ${limit}`}`);

  const startingNodes = res.records.map((record) => record.get("entries"));

  await driver.close();
  return startingNodes;
}

async function getEndingNodes(
  limit: number,
  query?: string
): Promise<string[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(
    `
    MATCH ()-[:LINKS_TO]->(n)
    ${query ? `WHERE toLower(n.title) CONTAINS toLower("${query}")` : ""}
    RETURN DISTINCT n.title as entries
    ${limit === 0 ? "" : `LIMIT ${limit}`}`
  );

  const endingNodes = res.records.map((record) => record.get("entries"));

  await driver.close();
  return endingNodes;
}

async function getRandomStartingNode(): Promise<string[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(`
MATCH (n)-[:LINKS_TO]->()
WHERE rand() < 0.00001
WITH n
LIMIT 100
WITH collect(n) AS sampledNodes
RETURN sampledNodes[toInteger(rand() * size(sampledNodes))].title AS entries
LIMIT 1`);

  const randomNode = res.records.map((record) => record.get("entries"));

  await driver.close();
  return randomNode[0];
}

async function getRandomEndingNode(): Promise<string[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(`
MATCH ()-[:LINKS_TO]->(n)
WHERE rand() < 0.00001
WITH n
LIMIT 100
WITH collect(n) AS sampledNodes
RETURN sampledNodes[toInteger(rand() * size(sampledNodes))].title AS entries
LIMIT 1`);

  const randomNode = res.records.map((record) => record.get("entries"));

  await driver.close();
  return randomNode[0];
}

Bun.serve({
  idleTimeout: 255, // 20 minute
  port: 3001,
  routes: {
    "/entries": {
      GET: async (req) => {
        const url = new URL(req.url);
        const query = url.searchParams.get("query");
        const isStartingEntry = url.searchParams.get("start");

        if (query || isStartingEntry) {
          if (!query) {
            return new Response(
              JSON.stringify({ error: "Query parameter is required." }),
              {
                status: 400,
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                },
              }
            );
          }
          if (!isStartingEntry) {
            return new Response(
              JSON.stringify({
                error: "start parameter is required.",
              }),
              {
                status: 400,
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                },
              }
            );
          }
          if (isStartingEntry !== "true" && isStartingEntry !== "false") {
            return new Response(
              JSON.stringify({
                error: "start must be 'true' or 'false'.",
              }),
              {
                status: 400,
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                },
              }
            );
          }

          if (isStartingEntry === "true") {
            return new Response(
              JSON.stringify(await getStartingNodes(100, query)),
              {
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                },
              }
            );
          } else {
            return new Response(
              JSON.stringify(await getEndingNodes(100, query)),
              {
                headers: {
                  "Content-Type": "application/json",
                  "Access-Control-Allow-Origin": "*",
                },
              }
            );
          }
        } else {
          return new Response(
            JSON.stringify({
              error: "Query parameter or start parameter is required.",
            }),
            {
              status: 400,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );
        }
      },
    },
    "/solve": {
      GET: async (req) => {
        const url = new URL(req.url);
        const start = url.searchParams.get("start");
        const end = url.searchParams.get("end");

        if (!start || !end)
          return new Response(
            JSON.stringify({
              error: "Both start and end parameters are required.",
            }),
            {
              status: 400,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );

        return new Response(JSON.stringify(await getPath(start, end)), {
          headers: {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          },
        });
      },
    },
    "/random": {
      GET: async (req) => {
        const url = new URL(req.url);
        const start = url.searchParams.get("start");

        if (start === null) {
          return new Response(
            JSON.stringify({
              error:
                "start parameter is required. Use 'true' for starting nodes or 'false' for ending nodes.",
            }),
            {
              status: 400,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );
        }

        if (start !== "true" && start !== "false") {
          return new Response(
            JSON.stringify({
              error: "start must be 'true' or 'false'.",
            }),
            {
              status: 400,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );
        }

        try {
          const randomEntries =
            start === "true"
              ? await getRandomStartingNode()
              : await getRandomEndingNode();

          return new Response(JSON.stringify(randomEntries), {
            headers: {
              "Content-Type": "application/json",
              "Access-Control-Allow-Origin": "*",
            },
          });
        } catch (error) {
          return new Response(
            JSON.stringify({ error: "Failed to fetch random entries." }),
            {
              status: 500,
              headers: {
                "Content-Type": "application/json",
                "Access-Control-Allow-Origin": "*",
              },
            }
          );
        }
      },
    },
  },
});

// be able to query with string to match startingNodes and endingNodes since there are many
