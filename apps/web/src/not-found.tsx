import { Container, Heading, Link, Text } from '@radix-ui/themes';
import { Link as RouterLink } from '@tanstack/react-router';

/**
The page for an address that matches no route. The server sends it with a 404
status.
*/
export function NotFound(): React.JSX.Element {
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          Page not found
        </Heading>
        <Text as="p" color="gray" mt="3" size="4">
          There’s nothing at this address.
        </Text>
        <Text as="p" mt="3" size="4">
          <Link asChild>
            <RouterLink to="/">Go to the home page</RouterLink>
          </Link>
        </Text>
      </main>
    </Container>
  );
}
