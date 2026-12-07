import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Route } from '../../../src/app/routes/index.tsx';
import { m } from '../../../src/lib/paraglide/messages.js';
import { renderPage } from '../../support/render.tsx';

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
