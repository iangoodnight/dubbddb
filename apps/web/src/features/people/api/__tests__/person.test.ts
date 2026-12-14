import { describe, expect, it } from 'vitest';

import { apiUrl, requests } from '../../../../testing/api-mock.ts';
import { ids, wren, wrenNeighborhood } from '../../../../testing/fixtures.ts';
import { fetchNeighborhood, fetchPerson } from '../person.ts';

describe('fetchPerson and fetchNeighborhood', () => {
  it('read a person', async () => {
    await expect(fetchPerson(ids.wren)).resolves.toStrictEqual(wren);
  });

  it("read a person's neighborhood", async () => {
    await expect(fetchNeighborhood(ids.wren)).resolves.toStrictEqual(
      wrenNeighborhood,
    );
    expect(requests).toStrictEqual([
      `${apiUrl}/v1/people/${ids.wren}/neighborhood`,
    ]);
  });
});
