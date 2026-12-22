import { isRecord } from '@goodnight-dev/predicate';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const composeFile = new URL('../../../infra/compose.yaml', import.meta.url);

/** A service in the local stack, `infra/compose.yaml`. */
export type StackService = 'mailpit' | 'neo4j' | 'postgres';

/**
 * The image that the local stack pins for `service`. Tests run against the same
 * build, so an image update from Dependabot is tested before it merges.
 */
export async function composeImage(service: StackService): Promise<string> {
  const compose: unknown = parse(await readFile(composeFile, 'utf8'));
  const services = isRecord(compose) ? compose['services'] : undefined;
  const definition = isRecord(services) ? services[service] : undefined;
  const image = isRecord(definition) ? definition['image'] : undefined;
  if (typeof image !== 'string') {
    throw new TypeError(
      `${fileURLToPath(composeFile)} has no image for ${service}.`,
    );
  }
  return image;
}
