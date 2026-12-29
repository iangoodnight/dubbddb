import { Link as RouterLink } from '@tanstack/react-router';
import { useId } from 'react';

import { NameList } from '../../../components/name-list.tsx';
import { DataList } from '../../../components/ui/data-list.ts';
import { Container, Section } from '../../../components/ui/layout.ts';
import { Table } from '../../../components/ui/table.ts';
import { Heading, Link, Text } from '../../../components/ui/typography.ts';
import { m } from '../../../lib/paraglide/messages.js';
import { getLocale } from '../../../lib/paraglide/runtime.js';
import type { ReceivedNeighborhood, ReceivedPerson } from '../api/person.ts';
import type { Role, RoleCredit } from '../utils/roles.ts';
import { rolesOf } from '../utils/roles.ts';

import { GraphSection } from './graph-section.tsx';

/** What the page calls each role that it knows. */
const roleNames = {
  background: m.roleBackground,
  main: m.roleMain,
  supporting: m.roleSupporting,
} as const satisfies Record<NonNullable<RoleCredit['role']>, () => string>;

/**
 * A person's page: their name, their other names, and each character they
 * voiced, with everyone the catalog credits as that character. The tables carry
 * everything the graph shows, as text for screen readers, search engines, and
 * link previews.
 */
export function PersonPage({
  neighborhood,
  person,
}: {
  /**
   * The part of the graph around the person: the characters they voiced,
   * everyone the catalog credits as those characters, and the productions and
   * works of those credits.
   */
  readonly neighborhood: ReceivedNeighborhood;
  /** The person whose page it is. */
  readonly person: ReceivedPerson;
}): React.JSX.Element {
  const roles = rolesOf(neighborhood, person.id, getLocale());
  return (
    <Container asChild px="4" py="9" size="3">
      <main>
        <Heading as="h1" lang={person.nameLanguage} size="8">
          {person.name}
        </Heading>
        {person.aliases.length > 0 && (
          <DataList.Root mt="4">
            <DataList.Item>
              <DataList.Label>{m.personOtherNames()}</DataList.Label>
              <DataList.Value>
                <NameList
                  names={person.aliases.map(({ language, name }) => ({
                    id: `${language} ${name}`,
                    language,
                    name,
                  }))}
                />
              </DataList.Value>
            </DataList.Item>
          </DataList.Root>
        )}
        <Heading as="h2" mt="7" size="6">
          {m.personRoles()}
        </Heading>
        {roles.length === 0 ? (
          <Text as="p" color="gray" mt="3">
            {m.personNoRoles()}
          </Text>
        ) : (
          <>
            <GraphSection
              name={person.name}
              neighborhood={neighborhood}
              personId={person.id}
            />
            {roles.map((role) => (
              <RoleSection
                key={role.character.id}
                personId={person.id}
                role={role}
              />
            ))}
          </>
        )}
      </main>
    </Container>
  );
}

function RoleSection({
  personId,
  role,
}: {
  readonly personId: string;
  readonly role: Role;
}) {
  const headingId = useId();
  return (
    <Section aria-labelledby={headingId} size="1">
      <Heading as="h3" id={headingId} lang={role.character.language} size="4">
        {role.character.name}
      </Heading>
      <Table.Root mt="3" variant="surface">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell>{m.creditPerson()}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{m.creditWork()}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>
              {m.creditProduction()}
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{m.creditRole()}</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {role.credits.map((credit) => (
            <Table.Row key={credit.id}>
              <Table.RowHeaderCell>
                {credit.person.id === personId ? (
                  <Text lang={credit.person.language} weight="bold">
                    {credit.person.name}
                  </Text>
                ) : (
                  <Link asChild>
                    <RouterLink
                      lang={credit.person.language}
                      params={{ id: credit.person.id }}
                      to="/people/$id"
                    >
                      {credit.person.name}
                    </RouterLink>
                  </Link>
                )}
                {credit.creditedAs !== undefined && (
                  <Text as="div" color="gray" size="1">
                    {m.creditCreditedAs({ name: credit.creditedAs })}
                  </Text>
                )}
              </Table.RowHeaderCell>
              <Table.Cell lang={credit.work.language}>
                {credit.work.name}
              </Table.Cell>
              <Table.Cell lang={credit.production.language}>
                {credit.production.name}
              </Table.Cell>
              <Table.Cell>
                {credit.role === undefined
                  ? m.roleOther()
                  : roleNames[credit.role]()}
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Section>
  );
}
