import type { Neighborhood, Person } from '@dubbddb/contracts';
import { personSchema } from '@dubbddb/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';

import { ApiError } from '../../../lib/api-client.ts';

import { fetchNeighborhood, fetchPerson } from './person.ts';

/** A person and the part of the graph around them: what their page shows. */
export interface PersonData {
  readonly neighborhood: Neighborhood;
  readonly person: Person;
}

/**
 * Fetches the person with the id `id` and their neighborhood into
 * `queryClient`, both at once, and returns the person. Data already in the
 * cache is used as it is. Throws TanStack Router's notFound() for an id the
 * catalog doesn't have, or couldn't have issued, so the page is a 404.
 */
export async function loadPerson(
  queryClient: QueryClient,
  id: string,
): Promise<Person> {
  if (!personSchema.shape.id.safeParse(id).success) {
    throw notFound();
  }
  const queries = [
    queryClient.query({ ...personQuery(id), staleTime: 'static' }),
    queryClient.query({ ...neighborhoodQuery(id), staleTime: 'static' }),
  ] as const;
  // Both settle before the page renders, even when one fails first. A query
  // still pending would go to the browser unfinished, and fail there.
  await Promise.allSettled(queries);
  try {
    const [person] = await Promise.all(queries);
    return person;
  } catch (error) {
    if (error instanceof ApiError && error.problem.code === 'not_found') {
      throw notFound();
    }
    throw error;
  }
}

/**
 * The person with the id `id` and their neighborhood, which `loadPerson` has
 * already fetched.
 */
export function usePersonData(id: string): PersonData {
  const { data: person } = useSuspenseQuery(personQuery(id));
  const { data: neighborhood } = useSuspenseQuery(neighborhoodQuery(id));
  return { neighborhood, person };
}

function neighborhoodQuery(id: string) {
  return queryOptions({
    queryFn: async () => await fetchNeighborhood(id),
    queryKey: ['people', id, 'neighborhood'],
  });
}

function personQuery(id: string) {
  return queryOptions({
    queryFn: async () => await fetchPerson(id),
    queryKey: ['people', id],
  });
}
