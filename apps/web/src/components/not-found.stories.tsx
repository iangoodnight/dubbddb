import preview from '../../.storybook/preview.tsx';

import { NotFound } from './not-found.tsx';

const meta = preview.meta({
  component: NotFound,
  parameters: { layout: 'fullscreen' },
  title: 'Design System/NotFound',
});

/**
An address that matches none of the site's pages.
*/
export const Default = meta.story({});
