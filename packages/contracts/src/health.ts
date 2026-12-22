import { z } from 'zod';

import type { ReadonlyDeep } from './readonly.ts';

/** Whether a database answered the health check. */
const databaseStatusSchema = z.enum(['down', 'up']).meta({ examples: ['up'] });

/**
 * The body of `GET /health`: the running build, and whether each database
 * answers. `status` is `ok` only when both do.
 */
export const healthReportSchema = z
  .object({
    commit: z
      .string()
      .optional()
      .meta({
        description:
          "The commit the build came from. Absent when the build doesn't know it, as in development.",
        examples: ['4f9c2d7e1a3b5c6d8e0f2a4b6c8d0e1f3a5b7c9d'],
      }),
    databases: z
      .object({
        neo4j: databaseStatusSchema,
        postgres: databaseStatusSchema,
      })
      .meta({ description: 'Whether each database answered in time.' }),
    status: z.enum(['ok', 'unavailable']).meta({
      description:
        '`ok` when both databases answer, and `unavailable` otherwise.',
      examples: ['ok'],
    }),
    version: z.string().meta({
      description: 'The version of the build.',
      examples: ['0.1.0'],
    }),
  })
  .meta({
    description: 'The running build, and whether each database answers.',
    id: 'HealthReport',
  });

/** The body of `GET /health`: the build, and whether each database answers. */
export type HealthReport = ReadonlyDeep<z.infer<typeof healthReportSchema>>;
