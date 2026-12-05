// Applies the graph's schema to the Neo4j at NEO4J_URI. Run it with
// `pnpm graph:migrate` from the repository root, which reads `.env`.
import { createGraph } from '../src/driver.ts';
import { applySchema, schemaStatements } from '../src/schema.ts';

const settings = {
  NEO4J_PASSWORD: process.env['NEO4J_PASSWORD'],
  NEO4J_URI: process.env['NEO4J_URI'],
  NEO4J_USERNAME: process.env['NEO4J_USERNAME'],
};
const missing = Object.entries(settings)
  .filter(([, value]) => value === undefined || value === '')
  .map(([name]) => name);

if (missing.length > 0) {
  process.stderr.write(
    `${missing.join(', ')} not set. Copy .env.example to .env, or set them in the environment.\n`,
  );
  process.exitCode = 1;
} else {
  const graph = createGraph({
    password: settings.NEO4J_PASSWORD ?? '',
    url: settings.NEO4J_URI ?? '',
    username: settings.NEO4J_USERNAME ?? '',
  });
  try {
    await applySchema(graph);
    process.stdout.write(
      `Applied ${String(schemaStatements.length)} schema statements.\n`,
    );
  } finally {
    await graph.close();
  }
}
