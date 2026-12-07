import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isNotFound } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  loadPerson,
  usePersonData,
} from '../../../../src/features/people/api/load-person.ts';
import { ApiProblem } from '../../../../src/lib/api-client.ts';
import { apiUrl, failWith, requests } from '../../../support/api-mock.ts';
import { ids, wren, wrenNeighborhood } from '../../../support/fixtures.ts';

// The requests a person's page makes: the person, and their neighborhood.
const pageRequests = [
  `${apiUrl}/v1/people/${ids.wren}`,
  `${apiUrl}/v1/people/${ids.wren}/neighborhood`,
];

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('The promise resolved.');
}

function PersonSummary({ id }: { readonly id: string }) {
  const { neighborhood, person } = usePersonData(id);
  return (
    <p>
      {person.name} {neighborhood.nodes.length}
    </p>
  );
}

describe('loadPerson', () => {
  it('fetches the person and their neighborhood, both at once', async () => {
    await expect(
      loadPerson(new QueryClient(), ids.wren),
    ).resolves.toStrictEqual(wren);
    // In either order, since the two requests run at the same time.
    expect(requests).toHaveLength(pageRequests.length);
    expect(requests).toStrictEqual(expect.arrayContaining(pageRequests));
  });

  it('uses what the cache already holds', async () => {
    const queryClient = new QueryClient();
    await loadPerson(queryClient, ids.wren);
    await loadPerson(queryClient, ids.wren);
    expect(requests).toHaveLength(pageRequests.length);
  });

  it('is not found for a person the catalog lacks', async () => {
    failWith('not_found');
    const error = await caught(loadPerson(new QueryClient(), ids.mika));
    expect(isNotFound(error)).toBe(true);
  });

  it('is not found, without asking, for an id the catalog could never issue', async () => {
    const error = await caught(loadPerson(new QueryClient(), 'wren'));
    expect(isNotFound(error)).toBe(true);
    expect(requests).toStrictEqual([]);
  });

  it('passes on any other problem', async () => {
    failWith('unavailable');
    const error = await caught(loadPerson(new QueryClient(), ids.wren));
    expect(error).toBeInstanceOf(ApiProblem);
  });
});

describe('usePersonData', () => {
  it('reads what loadPerson fetched', async () => {
    const queryClient = new QueryClient();
    await loadPerson(queryClient, ids.wren);
    render(
      <QueryClientProvider client={queryClient}>
        <PersonSummary id={ids.wren} />
      </QueryClientProvider>,
    );
    expect(
      screen.getByText(
        `Wren Calloway ${String(wrenNeighborhood.nodes.length)}`,
      ),
    ).toBeInTheDocument();
  });
});
