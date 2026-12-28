import { describe, expect, it } from 'vitest';

import { answerWith, apiUrl, requests } from '../../../../testing/api-mock.ts';
import {
  edge,
  ids,
  newerEdge,
  newerNode,
  wren,
  wrenNeighborhood,
} from '../../../../testing/fixtures.ts';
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

  it("leave out a node of a kind that the page doesn't know, with its edges", async () => {
    answerWith({
      ...wrenNeighborhood,
      edges: [
        ...wrenNeighborhood.edges,
        edge(newerNode.key, 'of', ids.lanterns),
        edge(ids.skyward, 'of', newerNode.key),
      ],
      nodes: [newerNode, ...wrenNeighborhood.nodes],
    });
    await expect(fetchNeighborhood(ids.wren)).resolves.toStrictEqual(
      wrenNeighborhood,
    );
  });

  it("leave out an edge of a kind that the page doesn't know", async () => {
    answerWith({
      ...wrenNeighborhood,
      edges: [newerEdge, ...wrenNeighborhood.edges],
    });
    await expect(fetchNeighborhood(ids.wren)).resolves.toStrictEqual(
      wrenNeighborhood,
    );
  });
});
