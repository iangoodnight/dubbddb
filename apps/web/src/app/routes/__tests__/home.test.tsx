import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { m } from '../../../lib/paraglide/messages.js';
import { renderPage } from '../../../testing/render.tsx';
import { Route } from '../index.tsx';

describe('the home page', () => {
  it('names the site in its main heading', async () => {
    const { component: HomePage } = Route.options;
    if (HomePage === undefined) {
      throw new Error('The home route has no component.');
    }
    renderPage(<HomePage />);
    const main = await screen.findByRole('main');
    expect(main).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.siteName() }),
    );
  });
});
