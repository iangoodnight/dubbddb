import { z } from 'zod';

/**
Whether a database answered the health check.
*/
const databaseStatusSchema = z.enum(['down', 'up']);

/**
The body of `GET /health`: the running build, and whether each database
answers. `status` is `ok` only when both do.
*/
export const healthReportSchema = z.object({
  // The commit the build came from. Absent when the build doesn't know it, as
  // in development.
  commit: z.string().optional(),
  databases: z.object({
    neo4j: databaseStatusSchema,
    postgres: databaseStatusSchema,
  }),
  status: z.enum(['ok', 'unavailable']),
  version: z.string(),
});

export type HealthReport = z.infer<typeof healthReportSchema>;
