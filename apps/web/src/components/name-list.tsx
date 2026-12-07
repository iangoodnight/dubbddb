import { getLocale } from '../lib/paraglide/runtime.js';

/**
A name to list, with the language and script it's written in, and a key that
tells it apart from the other names.
*/
export interface ListedName {
  readonly id: string;
  readonly language: string;
  readonly name: string;
}

interface Part {
  readonly key: string;
  readonly language?: string;
  readonly text: string;
}

/**
`names`, joined the way the reader's locale joins a list, such as "A, B, and
C" in English. Each name keeps its own language, so screen readers and fonts
treat its script correctly (ADR 0006).
*/
export function NameList({
  names,
}: {
  readonly names: readonly ListedName[];
}): React.JSX.Element {
  return (
    <>
      {listParts(names, getLocale()).map(({ key, language, text }) => (
        <span key={key} lang={language}>
          {text}
        </span>
      ))}
    </>
  );
}

/**
The pieces of the formatted list: each name with its language, and the
separators between them in the reader's locale.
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
    const { done, value: name } = remaining.next();
    if (done === true) {
      throw new Error('The formatted list has more names than it was given.');
    }
    return { key: name.id, language: name.language, text: part.value };
  });
}
