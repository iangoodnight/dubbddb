import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { format, resolveConfig } from 'prettier';

/**
The generated types, committed so that changes show up in review.
*/
export const schemaTypesPath = fileURLToPath(
  new URL('../src/schema.ts', import.meta.url),
);

const codegenCli = fileURLToPath(
  new URL('cli/bin.js', import.meta.resolve('kysely-codegen')),
);

/**
Generates the Kysely types for the database at `url` with kysely-codegen,
formatted like the rest of the repository. Names are camelCase, to match the
plugin in `createDatabase`. Kysely's migration tables and graphile-worker's
job tables are left out.
*/
export async function generateSchemaTypes(url: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'dubbddb-codegen-'));
  try {
    const outFile = path.join(directory, 'schema.ts');
    await promisify(execFile)(process.execPath, [
      codegenCli,
      '--camel-case',
      '--dialect',
      'postgres',
      '--url',
      url,
      '--exclude-pattern',
      '{graphile_worker.*,kysely_*}',
      '--out-file',
      outFile,
    ]);
    const options = await resolveConfig(schemaTypesPath);
    return await format(await readFile(outFile, 'utf8'), {
      ...options,
      filepath: schemaTypesPath,
    });
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}
