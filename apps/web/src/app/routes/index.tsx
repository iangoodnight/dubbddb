import { Container, Heading, Text } from '@radix-ui/themes';
import { createFileRoute } from '@tanstack/react-router';

import { m } from '../../lib/paraglide/messages.js';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          {m.siteName()}
        </Heading>
        <Text as="p" color="gray" mt="3" size="4">
          {m.siteDescription()}
        </Text>
      </main>
    </Container>
  );
}
