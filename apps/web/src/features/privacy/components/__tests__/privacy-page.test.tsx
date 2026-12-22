import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { m } from '../../../../lib/paraglide/messages.js';
import { renderPage } from '../../../../testing/render.tsx';
import {
  lastChanged,
  policyHistory,
  privacyAddress,
  PrivacyPage,
} from '../privacy-page.tsx';

/**
 * How many times the page gives its address for writing in: with a question,
 * to delete an account, about the catalog, and for a reader's rights.
 */
const placesToWrite = 4;

describe('the privacy page', () => {
  it('says what it is in its main heading', async () => {
    renderPage(<PrivacyPage />);
    const main = await screen.findByRole('main');
    expect(main).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.privacyTitle() }),
    );
  });

  it('has a part for each of its subjects', async () => {
    renderPage(<PrivacyPage />);
    const headings = await screen.findAllByRole('heading', { level: 2 });
    expect(headings.map(({ textContent }) => textContent)).toStrictEqual([
      m.privacyReadingHeading(),
      m.privacyAccountsHeading(),
      m.privacyProvidersHeading(),
      m.privacyBackupsHeading(),
      m.privacyCatalogHeading(),
      m.privacyRightsHeading(),
      m.privacyChangesHeading(),
    ]);
  });

  it('names every provider', async () => {
    renderPage(<PrivacyPage />);
    await screen.findByRole('main');
    for (const term of [
      m.privacyFlyTerm(),
      m.privacySentryTerm(),
      m.privacyUptimeTerm(),
      m.privacySignInTerm(),
      m.privacyPostmarkTerm(),
      m.privacyProtonTerm(),
    ]) {
      expect(screen.getByText(term)).toBeInTheDocument();
    }
  });

  it('links each request to the privacy address', async () => {
    renderPage(<PrivacyPage />);
    const links = await screen.findAllByRole('link', { name: privacyAddress });
    expect(links).toHaveLength(placesToWrite);
    for (const link of links) {
      expect(link).toHaveAttribute('href', `mailto:${privacyAddress}`);
    }
  });

  it('says when it last changed, and links to its history', async () => {
    renderPage(<PrivacyPage />);
    await expect(screen.findByRole('time')).resolves.toHaveAttribute(
      'datetime',
      lastChanged,
    );
    expect(
      screen.getByRole('link', { name: m.privacyHistoryLink() }),
    ).toHaveAttribute('href', policyHistory);
  });
});
