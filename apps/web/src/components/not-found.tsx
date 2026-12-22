import { Link as RouterLink } from '@tanstack/react-router';

import { m } from '../lib/paraglide/messages.js';

import { Container } from './ui/layout.ts';
import { Heading, Link, Text } from './ui/typography.ts';

/**
 * The page for an address that matches no route. The server sends it with a 404
 * status.
 */
export function NotFound(): React.JSX.Element {
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          {m.notFoundTitle()}
        </Heading>
        <Text as="p" color="gray" mt="3" size="4">
          {m.notFoundDescription()}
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
