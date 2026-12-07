import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotFound } from '../../src/components/not-found.tsx';
import { m } from '../../src/lib/paraglide/messages.js';
import { renderPage } from '../support/render.tsx';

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
