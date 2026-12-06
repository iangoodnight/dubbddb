import { Container, Heading, Text } from '@radix-ui/themes';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          dubbddb
        </Heading>
        <Text as="p" color="gray" mt="3" size="4">
          A fan-curated database of anime dub voice actors, explored as a graph.
        </Text>
      </main>
    </Container>
  );
}
