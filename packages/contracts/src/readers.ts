/**
 * The headers with which the web server passes along the address of the reader
 * it renders a page for, so the API's rate limit counts that reader rather than
 * the web server (ADR 0019). The API believes the address only when the secret
 * matches the one the two apps share.
 */
export const readerHeaders = {
  /** The reader's IPv4 or IPv6 address. */
  address: 'dubbddb-reader-address',
  /** The secret the web server and the API share. */
  secret: 'dubbddb-forwarding-secret',
} as const;
