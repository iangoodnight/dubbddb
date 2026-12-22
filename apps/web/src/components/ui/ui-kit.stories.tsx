import preview from '../../../.storybook/preview.tsx';

import { Card } from './card.ts';
import { DataList } from './data-list.ts';
import { Container, Flex } from './layout.ts';
import { Table } from './table.ts';
import { Heading, Link, Text } from './typography.ts';

// The UI kit's components, as the app uses them, which its docs page shows
// (ui-kit.mdx). The files in this folder only re-export the kit, so they have
// no stories of their own.
const meta = preview.meta({ title: 'Design System/UI kit' });

/**
 * Headings at the sizes a page uses, and text at each size it gives a paragraph
 * or a note, with a link in a sentence.
 */
export const Typography = meta.story({
  render: () => (
    <>
      <Heading as="h1" size="8">
        A page’s title
      </Heading>
      <Text as="p" color="gray" mt="3" size="4">
        A page’s opening paragraph, in gray where it describes what went wrong.
      </Text>
      <Heading as="h2" mt="7" size="6">
        A section
      </Heading>
      <Heading as="h3" mt="4" size="4">
        A part of a section
      </Heading>
      <Text as="p" mt="3" size="3">
        A paragraph of the privacy policy, with a{' '}
        <Link href="#typography" underline="always">
          link in a sentence
        </Link>
        , always underlined.
      </Text>
      <Text as="div" color="gray" mt="2" size="1">
        A note under a value
      </Text>
    </>
  ),
});

/**
 * Labeled values, a table of credits, and a card, as a person's page has them.
 */
export const Data = meta.story({
  render: () => (
    <Container size="3">
      <DataList.Root>
        <DataList.Item>
          <DataList.Label>A label</DataList.Label>
          <DataList.Value>Its value</DataList.Value>
        </DataList.Item>
      </DataList.Root>
      <Table.Root mt="4" variant="surface">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell>Person</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Role</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          <Table.Row>
            <Table.RowHeaderCell>A person</Table.RowHeaderCell>
            <Table.Cell>Main</Table.Cell>
          </Table.Row>
        </Table.Body>
      </Table.Root>
      <Flex mt="4">
        <Card size="1">
          <Text size="2">A card, such as the graph sits in</Text>
        </Card>
      </Flex>
    </Container>
  ),
});
