import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { m } from '../src/paraglide/messages.js';
import { Route } from '../src/routes/index.tsx';
import { renderPage } from './render.tsx';

describe('the home page', () => {
  it('names the site in its main heading', async () => {
    const { component: HomePage } = Route.options;
    if (HomePage === undefined) {
      throw new Error('The home route has no component.');
    }
    renderPage(<HomePage />);
    expect(await screen.findByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.siteName() }),
    );
  });
});
