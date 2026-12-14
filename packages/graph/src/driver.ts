import { auth, type Driver, driver } from 'neo4j-driver';

/**
Where Neo4j listens, and the account to connect as.
*/
export interface GraphConnection {
  readonly password: string;
  /**
  A Bolt URI, such as `bolt://localhost:7687`.
  */
  readonly url: string;
  readonly username: string;
}

/**
Connects to Neo4j. Call `close()` on the result to close its connection pool.
*/
export function createGraph({
  password,
  url,
  username,
}: GraphConnection): Driver {
  return driver(url, auth.basic(username, password));
}

/**
Runs a trivial query, which fails when Neo4j doesn't answer. It runs as an
auto-commit query, which the driver doesn't retry, so an unreachable Neo4j
fails at once instead of after the driver's retries.
*/
export async function pingGraph(graph: Driver): Promise<void> {
  const session = graph.session();
  try {
    await session.run('return 1');
  } finally {
    await session.close();
  }
}
