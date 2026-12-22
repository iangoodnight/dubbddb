import type { Neighborhood, Person } from '@dubbddb/contracts';
import { neighborhoodSchema, personSchema } from '@dubbddb/contracts';

import { getFromApi } from '../../../lib/api-client.ts';

/**
 * The part of the graph around a person: the characters they voiced, everyone
 * credited as those characters, and the productions and works of those credits.
 */
export async function fetchNeighborhood(id: string): Promise<Neighborhood> {
  return await getFromApi(
    `/v1/people/${encodeURIComponent(id)}/neighborhood`,
    neighborhoodSchema,
  );
}

/** A person from the catalog. */
export async function fetchPerson(id: string): Promise<Person> {
  return await getFromApi(`/v1/people/${encodeURIComponent(id)}`, personSchema);
}
