import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createGraph } from '../src/driver.ts';
import { applySchema, nodeLabels } from '../src/schema.ts';

const graph = createGraph(inject('graphConnection'));

afterAll(async () => {
  await graph.close();
});

beforeEach(async () => {
  await graph.executeQuery('match (node) detach delete node');
});

describe('applySchema', () => {
  it("adds a uniqueness constraint on each label's id", async () => {
    await applySchema(graph);
    const { records } = await graph.executeQuery(
      `show constraints
        yield name, labelsOrTypes, properties, type
        return name, labelsOrTypes, properties, type
        order by name`,
    );
    expect(records.map((record) => record.toObject())).toStrictEqual(
      nodeLabels.map((label) => ({
        labelsOrTypes: [label],
        name: `${label.toLowerCase()}_id`,
        properties: ['id'],
        type: 'NODE_PROPERTY_UNIQUENESS',
      })),
    );
  });

  it('is safe to apply again', async () => {
    await applySchema(graph);
    await expect(applySchema(graph)).resolves.toBeUndefined();
  });

  it('rejects two nodes with the same id', async () => {
    await applySchema(graph);
    const id = randomUUID();
    await graph.executeQuery('create (:Person {id: $id})', { id });
    await expect(
      graph.executeQuery('create (:Person {id: $id})', { id }),
    ).rejects.toThrow(/already exists/v);
  });
});
