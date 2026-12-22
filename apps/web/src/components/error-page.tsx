import { Link as RouterLink } from '@tanstack/react-router';
import { useEffect } from 'react';

import { reportError } from '../lib/monitoring/browser.ts';
import { m } from '../lib/paraglide/messages.js';
import { isUnexpected, problemMessage } from '../lib/problems.ts';

import { Container } from './ui/layout.ts';
import { Heading, Link, Text } from './ui/typography.ts';

/**
 * The page for an error that stopped a page from loading, such as the API being
 * unavailable. It says what happened in the reader's language, never in the
 * API's English, and reports an unexpected error to Sentry from the browser, so
 * a page that failed on the server is reported once, as it hydrates (ADR 0020).
 */
export function ErrorPage({
  error,
}: {
  /**
   * What stopped the page: a problem the API answered with, or any other error.
   */
  readonly error: unknown;
}): React.JSX.Element {
  useEffect(() => {
    if (isUnexpected(error)) {
      reportError(error);
    }
  }, [error]);
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          {m.errorTitle()}
        </Heading>
        <Text as="p" color="gray" mt="3" size="4">
          {problemMessage(error)}
        </Text>
        <Text as="p" mt="3" size="4">
          <Link asChild>
            <RouterLink to="/">{m.notFoundHomeLink()}</RouterLink>
          </Link>
        </Text>
      </main>
    </Container>
  );
}
