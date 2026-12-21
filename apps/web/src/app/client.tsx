import { StartClient } from '@tanstack/react-start/client';
import { startTransition, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { parseEnvironment } from '../config/environment.ts';
import { monitorBrowser } from '../lib/monitoring/browser.ts';

import { readSavedChoiceInBrowser } from './locale.ts';

// Start's client entry, with monitoring started before the page hydrates, so
// an error while it hydrates is held for Sentry too (ADR 0020), and the
// reader's saved choice of locale read before any message is.
monitorBrowser(parseEnvironment(import.meta.env).monitoring);
readSavedChoiceInBrowser();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  );
});
