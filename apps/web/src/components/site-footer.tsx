import { Link as RouterLink } from '@tanstack/react-router';

import { m } from '../lib/paraglide/messages.js';

import { Container } from './ui/layout.ts';
import { Link, Text } from './ui/typography.ts';

/** The footer under every page, which links to the privacy policy. */
export function SiteFooter(): React.JSX.Element {
  return (
    <Container asChild pb="6" px="4" size="3">
      <footer>
        <Text align="center" as="p" size="2">
          <Link asChild color="gray">
            <RouterLink to="/privacy">{m.footerPrivacy()}</RouterLink>
          </Link>
        </Text>
      </footer>
    </Container>
  );
}
