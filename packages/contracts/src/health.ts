import { z } from 'zod';

/**
Whether a database answered the health check.
*/
const databaseStatusSchema = z.enum(['down', 'up']);

/**
The body of `GET /health`: the running build, and whether each database
answers. `status` is `ok` only when both do.
*/
export const healthReportSchema = z
  .object({
    commit: z.string().optional().meta({
      description:
        "The commit the build came from. Absent when the build doesn't know it, as in development.",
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
    }),
    version: z.string().meta({ description: 'The version of the build.' }),
  })
  .meta({
    description: 'The running build, and whether each database answers.',
    id: 'HealthReport',
  });

export type HealthReport = z.infer<typeof healthReportSchema>;
