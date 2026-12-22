import { z } from 'zod';

import { idSchema, labelSchema, languageTagSchema } from './catalog.ts';
import { personSchema } from './person.ts';
import type { ReadonlyDeep } from './readonly.ts';

/** How big a part is, in the catalog's order. */
const creditRoleSchema = z.enum(['main', 'supporting', 'background']);

/** What kind of work it is, in the catalog's order. */
const workMediumSchema = z.enum([
  'anime',
  'game',
  'live_action',
  'western_animation',
]);

const personAttributesSchema = z
  .object({
    kind: z
      .literal('person')
      .meta({ description: 'What the node is.', examples: ['person'] }),
    name: personSchema.shape.name,
    nameLanguage: personSchema.shape.nameLanguage,
  })
  .meta({
    description: 'A node for someone who voices characters.',
    id: 'PersonAttributes',
  });

const characterAttributesSchema = z
  .object({
    kind: z
      .literal('character')
      .meta({ description: 'What the node is.', examples: ['character'] }),
    name: labelSchema.meta({
      description: 'The name the catalog lists the character under.',
      examples: ['Kaito Arashi'],
    }),
    nameLanguage: languageTagSchema.meta({
      description: 'The BCP 47 tag of the language and script of `name`.',
      examples: ['ja-Latn'],
    }),
  })
  .meta({
    description: 'A node for a character that people voice.',
    id: 'CharacterAttributes',
  });

const creditAttributesSchema = z
  .object({
    creditedAs: labelSchema.optional().meta({
      description:
        "The name the production's credits give the person, when it isn't the one the catalog lists them under.",
      examples: ['D. O. Ray'],
    }),
    kind: z
      .literal('credit')
      .meta({ description: 'What the node is.', examples: ['credit'] }),
    role: creditRoleSchema.meta({
      description:
        'How big the part is: a main, supporting, or background role.',
      examples: ['main'],
    }),
  })
  .meta({
    description:
      'A node for one person voicing one character in one production. Its edges lead to all three.',
    id: 'CreditAttributes',
  });

const productionAttributesSchema = z
  .object({
    isOriginal: z.boolean().meta({
      description: "Whether it's the original production rather than a dub.",
      examples: [false],
    }),
    kind: z
      .literal('production')
      .meta({ description: 'What the node is.', examples: ['production'] }),
    language: languageTagSchema.meta({
      description: 'The BCP 47 tag of the language it was recorded in.',
      examples: ['en'],
    }),
    name: labelSchema.meta({
      description:
        "The name that tells it apart from the work's other productions.",
      examples: ['Brightline English dub'],
    }),
  })
  .meta({
    description:
      'A node for a production of a work: its original version, or a dub. Its edge leads to the work.',
    id: 'ProductionAttributes',
  });

const workAttributesSchema = z
  .object({
    kind: z
      .literal('work')
      .meta({ description: 'What the node is.', examples: ['work'] }),
    medium: workMediumSchema.meta({
      description: 'What kind of work it is.',
      examples: ['anime'],
    }),
    title: labelSchema.meta({
      description: 'The title the catalog lists the work under.',
      examples: ['Starfall Academy'],
    }),
    titleLanguage: languageTagSchema.meta({
      description: 'The BCP 47 tag of the language and script of `title`.',
      examples: ['en'],
    }),
  })
  .meta({
    description: 'A node for a work, such as a series, a film, or a game.',
    id: 'WorkAttributes',
  });

/**
 * A node of a neighborhood: a person, a character, a credit, a production, or a
 * work, keyed by its id in the catalog.
 */
export const neighborhoodNodeSchema = z
  .object({
    attributes: z
      .discriminatedUnion('kind', [
        personAttributesSchema,
        characterAttributesSchema,
        creditAttributesSchema,
        productionAttributesSchema,
        workAttributesSchema,
      ])
      .meta({
        description:
          'What the node is, in `kind`, and what the catalog says about it.',
      }),
    key: idSchema.meta({
      description:
        "The id of the person, character, credit, production, or work. It's the same id that other routes use.",
      examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
    }),
  })
  .meta({
    description:
      'A node: a person, a character, a credit, a production, or a work.',
    id: 'NeighborhoodNode',
  });

const neighborhoodEdgeSchema = z
  .object({
    attributes: z
      .object({
        kind: z.enum(['as', 'by', 'in', 'of']).meta({
          description:
            'What the edge says: a credit is by a person, as a character, and in a production, and a production is of a work.',
          examples: ['by'],
        }),
      })
      .meta({ description: 'What the edge says.' }),
    key: z.string().meta({
      description:
        'Unique within the graph, and the same each time the graph is read.',
      examples: ['0194d3a2-7a10-7b4c-8d2e-3f4a5b6c7d8e:by'],
    }),
    source: idSchema.meta({
      description: 'The id of the credit or production that the edge leaves.',
      examples: ['0194d3a2-7a10-7b4c-8d2e-3f4a5b6c7d8e'],
    }),
    target: idSchema.meta({
      description: 'The id of the node that the edge points to.',
      examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
    }),
  })
  .meta({
    description:
      'An edge from a credit to the person, character, or production it names, or from a production to its work.',
    id: 'NeighborhoodEdge',
  });

/**
 * The body of `GET /v1/people/{id}/neighborhood`: the part of the graph around
 * a person, as a graphology serialized graph, which graphology's `Graph.from()`
 * reads. Nodes and edges come in key order, so the same graph always makes the
 * same body.
 */
export const neighborhoodSchema = z
  .object({
    attributes: z
      .object({})
      .meta({ description: "The graph's own attributes. It has none yet." }),
    edges: z
      .array(neighborhoodEdgeSchema)
      .meta({ description: 'The edges, in key order.' }),
    nodes: z
      .array(neighborhoodNodeSchema)
      .meta({ description: 'The nodes, in key order.' }),
    options: z
      .object({
        allowSelfLoops: z.literal(false).meta({
          description: 'No edge leads from a node back to itself.',
          examples: [false],
        }),
        multi: z.literal(false).meta({
          description:
            'No two edges lead from the same node to the same other node.',
          examples: [false],
        }),
        type: z.literal('directed').meta({
          description:
            'Each edge leads one way: from a credit to what it names, or from a production to its work.',
          examples: ['directed'],
        }),
      })
      .meta({
        description: 'The options that graphology builds the graph with.',
      }),
  })
  .meta({
    description:
      'The part of the graph around a person, as a graphology serialized graph: the characters they voiced, every credit for those characters, and the people, productions, and works that the credits name. Nodes and edges come in key order.',
    id: 'Neighborhood',
  });

/** What an edge says, such as that a credit is by a person. */
export type EdgeAttributes = NeighborhoodEdge['attributes'];

/** The part of the graph around a person, as a graphology serialized graph. */
export type Neighborhood = ReadonlyDeep<z.infer<typeof neighborhoodSchema>>;

/** An edge of a neighborhood, from a credit or a production. */
export type NeighborhoodEdge = Neighborhood['edges'][number];

/** A node of a neighborhood, keyed by its id in the catalog. */
export type NeighborhoodNode = Neighborhood['nodes'][number];

/** What a node holds, by the kind of entity it is. */
export type NodeAttributes = NeighborhoodNode['attributes'];
