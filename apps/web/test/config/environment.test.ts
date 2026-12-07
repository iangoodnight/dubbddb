import { describe, expect, it } from 'vitest';

import { parseEnvironment } from '../../src/config/environment.ts';

describe('parseEnvironment', () => {
  it("reads the API's address", () => {
    expect(
      parseEnvironment({ VITE_API_URL: 'https://api.dubbddb.example' }),
    ).toStrictEqual({ apiUrl: 'https://api.dubbddb.example' });
  });

  it('accepts the settings in .env.example', () => {
    expect(() =>
      parseEnvironment({ VITE_API_URL: 'http://127.0.0.1:3000' }),
    ).not.toThrow();
  });

  it('names the variable that is missing', () => {
    expect(() => parseEnvironment({})).toThrow('VITE_API_URL');
  });

  it('accepts only an http or https address', () => {
    expect(() =>
      parseEnvironment({ VITE_API_URL: 'ftp://api.dubbddb.example' }),
    ).toThrow('VITE_API_URL');
  });
});
