import preview from '../../.storybook/preview.tsx';

import { MessageWith } from './message-with.tsx';
import { Link } from './ui/typography.ts';

const meta = preview.meta({
  component: MessageWith,
  title: 'Design System/MessageWith',
});

/**
 * A link in the middle of a sentence, where the message puts its variable, as
 * the privacy policy links its email address.
 */
export const WithLink = meta.story({
  args: {
    element: (
      <Link href="mailto:privacy@dubbddb.test" underline="always">
        privacy@dubbddb.test
      </Link>
    ),
    message: (email) => `Write to ${email} with any question.`,
  },
});
