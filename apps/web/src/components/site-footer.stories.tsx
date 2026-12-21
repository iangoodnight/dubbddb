import preview from '../../.storybook/preview.tsx';

import { SiteFooter } from './site-footer.tsx';

const meta = preview.meta({
  component: SiteFooter,
  parameters: { layout: 'fullscreen' },
  title: 'Design System/SiteFooter',
});

/**
The footer under every page.
*/
export const Default = meta.story({});
