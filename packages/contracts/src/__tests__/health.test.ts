import { describe, expect, it } from 'vitest';

import type { HealthReport } from '../health.ts';
import { healthReportSchema } from '../health.ts';

const report: HealthReport = {
  databases: { neo4j: 'up', postgres: 'up' },
  status: 'ok',
  version: '0.0.0',
};

describe('healthReportSchema', () => {
  it('accepts a report from a build that does not know its commit', () => {
    expect(healthReportSchema.parse(report)).toStrictEqual(report);
  });

  it('accepts a report with a database down', () => {
    const degraded: HealthReport = {
      ...report,
      commit: '0123456789abcdef0123456789abcdef01234567',
      databases: { neo4j: 'down', postgres: 'up' },
      status: 'unavailable',
    };
    expect(healthReportSchema.parse(degraded)).toStrictEqual(degraded);
  });

  it('rejects a database status other than up or down', () => {
    expect(
      healthReportSchema.safeParse({
        ...report,
        databases: { neo4j: 'slow', postgres: 'up' },
      }).success,
    ).toBe(false);
  });
});
