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

export interface NodeEntry {
  title: string;
  url: string;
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

export async function getStartingNodes(
  limit: number,
  query?: string
): Promise<NodeEntry[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  let res;
  if (query) {
    res = await driver.executeQuery(`
      CALL db.index.fulltext.queryNodes("urlAndTitleIndex", "${query}") YIELD node, score
      MATCH (node)-[:LINKS_TO]->()
      RETURN DISTINCT node.title AS title, node.url AS url, score
      ORDER BY score DESC
      ${limit === 0 ? "" : `LIMIT ${limit}`}`);
  } else {
    res = await driver.executeQuery(`
      MATCH (n)-[:LINKS_TO]->()
      RETURN DISTINCT n.title AS title, n.url AS url
      ${limit === 0 ? "" : `LIMIT ${limit}`}`);
  }

  const startingNodes = res.records.map((record) => ({
    title: record.get("title"),
    url: record.get("url")
  }));

  await driver.close();
  return startingNodes;
}

export async function getEndingNodes(
  limit: number,
  query?: string
): Promise<NodeEntry[]> {
  const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

  let res;
  if (query) {
    res = await driver.executeQuery(
      `
      CALL db.index.fulltext.queryNodes("urlAndTitleIndex", "${query}") YIELD node, score
      MATCH ()-[:LINKS_TO]->(node)
      RETURN DISTINCT node.title AS title, node.url AS url, score
      ORDER BY score DESC
      ${limit === 0 ? "" : `LIMIT ${limit}`}`
    );
  } else {
    res = await driver.executeQuery(
      `
      MATCH ()-[:LINKS_TO]->(n)
      RETURN DISTINCT n.title AS title, n.url AS url
      ${limit === 0 ? "" : `LIMIT ${limit}`}`
    );
  }

  const endingNodes = res.records.map((record) => ({
    title: record.get("title"),
    url: record.get("url")
  }));

  await driver.close();
  return endingNodes;
}

export async function getRandomStartingNode(): Promise<string[]> {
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

export async function getRandomEndingNode(): Promise<string[]> {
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