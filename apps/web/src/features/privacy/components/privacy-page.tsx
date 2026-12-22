import type { ReactNode } from 'react';

import { MessageWith } from '../../../components/message-with.tsx';
import { DataList } from '../../../components/ui/data-list.ts';
import { Container } from '../../../components/ui/layout.ts';
import { Heading, Link, Text } from '../../../components/ui/typography.ts';
import { m } from '../../../lib/paraglide/messages.js';
import { getLocale } from '../../../lib/paraglide/runtime.js';

/** Where questions and requests about privacy go. */
export const privacyAddress = 'privacy@dubbddb.com';

/** The day the policy's text last changed, as an ISO 8601 date. */
export const lastChanged = '2026-12-18';

/** The policy's history: every commit that changed its text. */
export const policyHistory =
  'https://github.com/iangoodnight/dubbddb/commits/main/apps/web/src/features/privacy/messages/en.json';

/** A term in one of the policy's lists, and what the policy says about it. */
interface Term {
  readonly term: () => string;
  readonly text: () => string;
}

const reading: readonly Term[] = [
  { term: m.privacyBrowserTerm, text: m.privacyBrowser },
  { term: m.privacyLogsTerm, text: m.privacyLogs },
  { term: m.privacyLimitsTerm, text: m.privacyLimits },
  { term: m.privacyErrorsTerm, text: m.privacyErrors },
];

const accounts: readonly Term[] = [
  { term: m.privacyAccountTerm, text: m.privacyAccount },
  { term: m.privacySessionsTerm, text: m.privacySessions },
  { term: m.privacyCodesTerm, text: m.privacyCodes },
  { term: m.privacyAccountLimitsTerm, text: m.privacyAccountLimits },
];

const providers: readonly Term[] = [
  { term: m.privacyFlyTerm, text: m.privacyFly },
  { term: m.privacySentryTerm, text: m.privacySentry },
  { term: m.privacyUptimeTerm, text: m.privacyUptime },
  { term: m.privacySignInTerm, text: m.privacySignIn },
  { term: m.privacyPostmarkTerm, text: m.privacyPostmark },
  { term: m.privacyProtonTerm, text: m.privacyProton },
];

/**
 * The privacy policy: what dubbddb keeps about its readers, its curators, and
 * the people in its catalog, who else receives it, for how long, and how to ask
 * about it.
 */
export function PrivacyPage(): React.JSX.Element {
  return (
    <Container asChild px="4" py="9" size="2">
      <main>
        <Heading as="h1" size="8">
          {m.privacyTitle()}
        </Heading>
        <Text as="p" color="gray" mt="2">
          <MessageWith
            element={<LastChanged />}
            message={(date) => m.privacyLastChanged({ date })}
          />
        </Text>
        <Text as="p" mt="5" size="3">
          {m.privacyIntro()}
        </Text>
        <Paragraph>
          <WithAddress message={m.privacyOperator} />
        </Paragraph>
        <Part heading={m.privacyReadingHeading()}>
          <Paragraph>{m.privacyReadingIntro()}</Paragraph>
          <Terms terms={reading} />
        </Part>
        <Part heading={m.privacyAccountsHeading()}>
          <Paragraph>{m.privacyAccountsIntro()}</Paragraph>
          <Terms terms={accounts} />
          <Paragraph>{m.privacyPublicName()}</Paragraph>
          <Paragraph>
            <WithAddress message={m.privacyDeletion} />
          </Paragraph>
        </Part>
        <Part heading={m.privacyProvidersHeading()}>
          <Terms terms={providers} />
        </Part>
        <Part heading={m.privacyBackupsHeading()}>
          <Paragraph>{m.privacyBackups()}</Paragraph>
        </Part>
        <Part heading={m.privacyCatalogHeading()}>
          <Paragraph>{m.privacyCatalog()}</Paragraph>
          <Paragraph>
            <WithAddress message={m.privacyCatalogRequests} />
          </Paragraph>
        </Part>
        <Part heading={m.privacyRightsHeading()}>
          <Paragraph>
            <WithAddress message={m.privacyRights} />
          </Paragraph>
        </Part>
        <Part heading={m.privacyChangesHeading()}>
          <Paragraph>{m.privacyChanges()}</Paragraph>
          <Paragraph>
            <Link href={policyHistory}>{m.privacyHistoryLink()}</Link>
          </Paragraph>
        </Part>
      </main>
    </Container>
  );
}

/** The day the policy last changed, in the reader's locale. */
function LastChanged(): React.JSX.Element {
  // A date with no time of day, read and shown in UTC, so the server and the
  // browser show the same day wherever each one is.
  const day = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${lastChanged}T00:00:00Z`));
  return <time dateTime={lastChanged}>{day}</time>;
}

function Paragraph({
  children,
}: {
  readonly children: ReactNode;
}): React.JSX.Element {
  return (
    <Text as="p" mt="3">
      {children}
    </Text>
  );
}

/** One part of the policy, under its own heading. */
function Part({
  children,
  heading,
}: {
  readonly children: ReactNode;
  readonly heading: string;
}): React.JSX.Element {
  return (
    <section>
      <Heading as="h2" mt="7" size="6">
        {heading}
      </Heading>
      {children}
    </section>
  );
}

function Terms({
  terms,
}: {
  readonly terms: readonly Term[];
}): React.JSX.Element {
  return (
    <DataList.Root mt="4" orientation="vertical" size="3">
      {terms.map(({ term, text }) => (
        <DataList.Item key={term()}>
          <DataList.Label>{term()}</DataList.Label>
          <DataList.Value>{text()}</DataList.Value>
        </DataList.Item>
      ))}
    </DataList.Root>
  );
}

/** A message with the privacy address, as a link, in place of its `email`. */
function WithAddress({
  message,
}: {
  readonly message: (inputs: { readonly email: string }) => string;
}): React.JSX.Element {
  // Underlined, since a link in a sentence has to stand out by more than its
  // color (WCAG 2.2, 1.4.1).
  return (
    <MessageWith
      element={
        <Link href={`mailto:${privacyAddress}`} underline="always">
          {privacyAddress}
        </Link>
      }
      message={(email) => message({ email })}
    />
  );
}
