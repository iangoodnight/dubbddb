import { createFileRoute } from '@tanstack/react-router';

import { PrivacyPage } from '../../features/privacy/components/privacy-page.tsx';
import { m } from '../../lib/paraglide/messages.js';

export const Route = createFileRoute('/privacy')({
  head: () => ({ meta: [{ title: m.privacyPageTitle() }] }),
  component: PrivacyPage,
});
