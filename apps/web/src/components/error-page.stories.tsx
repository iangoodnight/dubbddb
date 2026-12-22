import preview from '../../.storybook/preview.tsx';
import { ApiError } from '../lib/api-client.ts';
import { problemFor } from '../testing/fixtures.ts';

import { ErrorPage } from './error-page.tsx';

const meta = preview.meta({
  component: ErrorPage,
  parameters: { layout: 'fullscreen' },
  title: 'Design System/ErrorPage',
});

/** The API doesn't answer: the error readers are likeliest to meet. */
export const Unavailable = meta.story({
  args: { error: new ApiError(problemFor('unavailable')) },
});

/** The reader sent more requests than the API's rate limit allows. */
export const RateLimited = meta.story({
  args: { error: new ApiError(problemFor('rate_limited')) },
});

/**
 * The catalog has no entry at the address, which a page that loads one entry
 * shows when the API answers that it's missing.
 */
export const EntryNotFound = meta.story({
  args: { error: new ApiError(problemFor('not_found')) },
});

/**
 * An error that didn't come from the API, such as a bug in the page, which gets
 * the same message as an error the API didn't expect.
 */
export const Unexpected = meta.story({
  args: { error: new Error('A bug in the page, for the story.') },
});
