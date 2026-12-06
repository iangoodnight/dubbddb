import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NotFound } from '../src/not-found.tsx';
import { m } from '../src/paraglide/messages.js';
import { renderPage } from './render.tsx';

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
