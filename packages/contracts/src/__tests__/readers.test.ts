import { describe, expect, it } from 'vitest';

import { readerHeaders } from '../readers.ts';

describe('readerHeaders', () => {
  it('names each header in lowercase, as Node hands headers to the API', () => {
    const names = Object.values(readerHeaders);
    expect(names).toStrictEqual(names.map((name) => name.toLowerCase()));
  });
});
