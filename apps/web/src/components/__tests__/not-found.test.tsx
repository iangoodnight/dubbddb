import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { m } from '../../lib/paraglide/messages.js';
import { renderPage } from '../../testing/render.tsx';
import { NotFound } from '../not-found.tsx';

describe('the not-found page', () => {
  it('says so in its main heading', async () => {
    renderPage(<NotFound />);
    expect(await screen.findByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.notFoundTitle() }),
    );
  });

  it('links to the home page', async () => {
    renderPage(<NotFound />);
    expect(
      await screen.findByRole('link', { name: m.notFoundHomeLink() }),
    ).toHaveAttribute('href', '/');
  });
});
