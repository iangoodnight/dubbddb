import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

import packageJson from '../package.json' with { type: 'json' };
import { buildApp } from '../src/app.ts';

/**
 * The OpenAPI document, committed so that changes to the API show up in review.
 */
export const openApiDocumentPath = fileURLToPath(
  new URL('../openapi.json', import.meta.url),
);

/**
 * Generates the OpenAPI document from the routes' schemas, formatted like the
 * rest of the repository. Describing the routes runs no queries, and neither
 * client connects before its first, so the clients point nowhere.
 */
export async function generateOpenApiDocument(): Promise<string> {
  // Nothing listens on port 9.
  const database = createDatabase('postgresql://nobody@127.0.0.1:9/nowhere');
  const graph = createGraph({
    password: 'nothing',
    url: 'bolt://127.0.0.1:9',
    username: 'nobody',
  });
  const app = await buildApp({
    corsOrigins: [],
    database,
    graph,
    version: packageJson.version,
  });
  try {
    await app.ready();
    const options = await resolveConfig(openApiDocumentPath);
    return await format(JSON.stringify(app.swagger()), {
      ...options,
      filepath: openApiDocumentPath,
    });
  } finally {
    await app.close();
    await Promise.all([database.destroy(), graph.close()]);
  }
}
