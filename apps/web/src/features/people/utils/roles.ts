import type { KnownNode, ReceivedNeighborhood } from '../api/person.ts';

/**
 * A character the person voiced, with every credit for voicing it that the
 * neighborhood holds: the person's own first, then everyone else's.
 */
export interface Role {
  readonly character: Named;
  readonly credits: readonly RoleCredit[];
}

/**
 * A credit for voicing a character: who, in which production of which work, and
 * how big a part.
 */
export interface RoleCredit {
  // The name the production's credits give the person, when it differs.
  readonly creditedAs: string | undefined;
  readonly id: string;
  readonly person: Named;
  readonly production: Named;
  // Undefined for a role that the API has and this page doesn't know.
  readonly role: 'background' | 'main' | 'supporting' | undefined;
  readonly work: Named;
}

type AttributesOf<K extends Kind> = Extract<NodeAttributes, { kind: K }>;
type Kind = NodeAttributes['kind'];

/** Something the catalog names, with the language and script of its name. */
interface Named {
  readonly id: string;
  readonly language: string;
  readonly name: string;
}

type NodeAttributes = KnownNode['attributes'];

/**
 * The roles of the person with the id `personId` in their neighborhood, sorted
 * by character name in `locale`.
 */
export function rolesOf(
  neighborhood: ReceivedNeighborhood,
  personId: string,
  locale: string,
): Role[] {
  type EdgeKind = ReceivedNeighborhood['edges'][number]['attributes']['kind'];
  const nodes = new Map(
    neighborhood.nodes.map(({ attributes, key }) => [key, attributes]),
  );
  const targets = new Map(
    neighborhood.edges.map(({ attributes, source, target }) => [
      `${source} ${attributes.kind}`,
      target,
    ]),
  );
  // The node that the `edge` edge from `source` leads to, which has to be a
  // `kind`.
  const node = <K extends Kind>(
    source: string,
    edge: EdgeKind,
    kind: K,
  ): AttributesOf<K> & { readonly key: string } => {
    const key = targets.get(`${source} ${edge}`) ?? '';
    const attributes = nodes.get(key);
    if (attributes === undefined || !isKind(attributes, kind)) {
      throw new Error(
        `The neighborhood has no ${kind} where the ${edge} edge from ${source} leads.`,
      );
    }
    return { ...attributes, key };
  };

  const credits = neighborhood.nodes
    .filter((creditNode) => isCredit(creditNode))
    .map(({ attributes, key }) => {
      const person = node(key, 'by', 'person');
      const character = node(key, 'as', 'character');
      const production = node(key, 'in', 'production');
      const work = node(production.key, 'of', 'work');
      return {
        character: named(character.key, character.name, character.nameLanguage),
        credit: {
          creditedAs: attributes.creditedAs,
          id: key,
          person: named(person.key, person.name, person.nameLanguage),
          production: named(
            production.key,
            production.name,
            production.language,
          ),
          role: attributes.role,
          work: named(work.key, work.title, work.titleLanguage),
        },
      };
    });

  const { compare } = new Intl.Collator(locale);
  // Sorting is stable: among credits that a pass ranks the same, the order of
  // the passes before it stands. So the person's own credits come first, then
  // the rest by work, production, and person.
  const sortCredits = (unsorted: readonly RoleCredit[]): RoleCredit[] =>
    unsorted
      .toSorted((left, right) => compare(left.person.name, right.person.name))
      .toSorted((left, right) =>
        compare(left.production.name, right.production.name),
      )
      .toSorted((left, right) => compare(left.work.name, right.work.name))
      .toSorted(
        (left, right) =>
          Number(right.person.id === personId) -
          Number(left.person.id === personId),
      );

  const characters = new Map(
    credits
      .filter(({ credit }) => credit.person.id === personId)
      .map(({ character }) => [character.id, character]),
  );
  return [...characters.values()]
    .toSorted((left, right) => compare(left.name, right.name))
    .map((character) => ({
      character,
      credits: sortCredits(
        credits
          .filter((entry) => entry.character.id === character.id)
          .map(({ credit }) => credit),
      ),
    }));
}

function isCredit(
  node: KnownNode,
): node is KnownNode & { readonly attributes: AttributesOf<'credit'> } {
  return isKind(node.attributes, 'credit');
}

function isKind<K extends Kind>(
  attributes: NodeAttributes,
  kind: K,
): attributes is AttributesOf<K> {
  return attributes.kind === kind;
}

function named(id: string, name: string, language: string): Named {
  return { id, language, name };
}
