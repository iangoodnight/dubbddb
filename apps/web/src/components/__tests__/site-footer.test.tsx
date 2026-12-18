import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { m } from '../../lib/paraglide/messages.js';
import { renderPage } from '../../testing/render.tsx';
import { SiteFooter } from '../site-footer.tsx';

describe('the site footer', () => {
  it('links to the privacy policy', async () => {
    renderPage(<SiteFooter />);
    expect(await screen.findByRole('contentinfo')).toContainElement(
      screen.getByRole('link', { name: m.footerPrivacy() }),
    );
    expect(
      screen.getByRole('link', { name: m.footerPrivacy() }),
    ).toHaveAttribute('href', '/privacy');
  });
});
