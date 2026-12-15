// The parts of Sentry's SDK the browser loads, after the page (ADR 0020).
// Naming them, rather than importing the whole package, keeps the rest of the
// SDK, such as session replay, out of the chunk.
export { captureException, init } from '@sentry/tanstackstart-react';
