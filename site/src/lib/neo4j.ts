import neo4j from 'neo4j-driver';

// Get environment variables
const URI = process.env.NEO4J_URI || 'neo4j://localhost:7687';
const USER = process.env.NEO4J_USER || 'neo4j';
const PASSWORD = process.env.NEO4J_PASSWORD || '';

export interface PathEntry {
  title: string;
  url: string;
}

export interface PathResult {
  time: number;
  paths: PathEntry[][];
}

export async function getPath(
  startingEntry: string,
  endingEntry: string
): Promise<PathResult | PathEntry[][]> {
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
    await driver.close();
    return [];
  } else {
    await driver.close();

    return {
      time: Math.round(t2 - t1),
      paths: res.records.map((record) => record.get("paths")),
    };
  }
}

// The legacy /api/entries endpoint still uses the Neo4j full-text index.
async function getEntries(query: string, isStart: boolean): Promise<PathEntry[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));
  const relationship = isStart ? '(node)-[:LINKS_TO]->()' : '()-[:LINKS_TO]->(node)';

  try {
    const result = await driver.executeQuery(
      `CALL db.index.fulltext.queryNodes("urlAndTitleIndex", $query) YIELD node, score
       MATCH ${relationship}
       RETURN DISTINCT node.title AS title, node.url AS url, score
       ORDER BY score DESC LIMIT 100`,
      { query }
    );

    return result.records.map((record) => ({
      title: record.get('title'),
      url: record.get('url')
    }));
  } finally {
    await driver.close();
  }
}

export const getStartingNodes = (query: string) => getEntries(query, true);
export const getEndingNodes = (query: string) => getEntries(query, false);

export async function getRandomStartingNode(): Promise<string> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(`
MATCH (n)-[:LINKS_TO]->()
WHERE rand() < 0.0000001
WITH n
LIMIT 100
WITH collect(n) AS sampledNodes
RETURN sampledNodes[toInteger(rand() * size(sampledNodes))].title AS entries
LIMIT 1`);

  const randomNode = res.records.map((record) => record.get("entries"));

  await driver.close();
  return randomNode[0];
}

export async function getRandomEndingNode(): Promise<string> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  const res = await driver.executeQuery(`
MATCH ()-[:LINKS_TO]->(n)
WHERE rand() < 0.0000001
WITH n
LIMIT 100
WITH collect(n) AS sampledNodes
RETURN sampledNodes[toInteger(rand() * size(sampledNodes))].title AS entries
LIMIT 1`);

  const randomNode = res.records.map((record) => record.get("entries"));

  await driver.close();
  return randomNode[0];
}

// Verify a node exists appropriately for role:
// - Start node: must have at least one outgoing relationship
// - End node:   must have at least one incoming relationship
export async function nodeExists(title: string, isStart: boolean): Promise<boolean> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  try {
    const query = isStart
      ? 'MATCH (n:Entry {title: $title})-[:LINKS_TO]->() RETURN COUNT(n) > 0 AS exists'
      : 'MATCH ()-[:LINKS_TO]->(n:Entry {title: $title}) RETURN COUNT(n) > 0 AS exists';

    const res = await driver.executeQuery(query, { title });

    if (res.records.length === 0) {
      return false;
    }
    const exists = res.records[0].get('exists') as boolean;
    return !!exists;
  } finally {
    await driver.close();
  }
}