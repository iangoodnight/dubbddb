import { getLocale } from '../lib/paraglide/runtime.js';

/**
 * A name to list, with the language and script it's written in, and a key that
 * tells it apart from the other names.
 */
export interface ListedName {
  /** What tells this name apart from the others in the list. */
  readonly id: string;
  /**
   * The language the name is written in, and its script when that differs from
   * the language's usual one, as a BCP 47 tag such as `ja` or `ja-Latn`.
   */
  readonly language: string;
  /** The name, as it's written. */
  readonly name: string;
}

interface Part {
  readonly key: string;
  readonly language?: string;
  readonly text: string;
}

/**
 * `names`, joined the way the reader's locale joins a list, such as "A, B, and
 * C" in English. Each name keeps its own language, so screen readers and fonts
 * treat its script correctly (ADR 0006). The list is one span, so a flex
 * container, such as a data list's value, lays it out as one item and keeps the
 * spaces around each separator.
 */
export function NameList({
  names,
}: {
  /** The names, in the order the list gives them. */
  readonly names: readonly ListedName[];
}): React.JSX.Element {
  return (
    <span>
      {listParts(names, getLocale()).map(({ key, language, text }) => (
        <span key={key} lang={language}>
          {text}
        </span>
      ))}
    </span>
  );
}

/**
 * The pieces of the formatted list: each name with its language, and the
 * separators between them in the reader's locale.
 */
function listParts(names: readonly ListedName[], locale: string): Part[] {
  const parts = new Intl.ListFormat(locale, {
    type: 'conjunction',
  }).formatToParts(names.map(({ name }) => name));
  // The list keeps the names in order, so the nth element is the nth name.
  const remaining = names.values();
  return parts.map((part, index) => {
    if (part.type === 'literal') {
      return { key: `separator ${String(index)}`, text: part.value };
    }
    const { value: name } = remaining.next();
    if (name === undefined) {
      throw new Error('The formatted list has more names than it was given.');
    }
    return { key: name.id, language: name.language, text: part.value };
  });
}
