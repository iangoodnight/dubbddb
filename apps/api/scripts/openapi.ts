// Regenerates openapi.json from the routes' schemas. Run it with
// `pnpm api:openapi` after changing a route or a schema in
// @dubbddb/contracts.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  generateOpenApiDocument,
  openApiDocumentPath,
} from './openapi-document.ts';

await writeFile(openApiDocumentPath, await generateOpenApiDocument());
process.stdout.write(
  `Wrote ${path.relative(process.cwd(), openApiDocumentPath)}.\n`,
);
