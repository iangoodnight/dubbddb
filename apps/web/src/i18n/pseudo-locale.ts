/**
A message in inlang's message format: a pattern, or the variants of one, chosen
by its selectors.
*/
export type Message = readonly Variant[] | string;

/**
The messages of one locale, keyed by name, with the file's schema URL.
*/
export type MessageFile = Readonly<Record<string, Message>>;

interface Variant {
  readonly declarations?: readonly string[];
  readonly description?: string;
  readonly match: Readonly<Record<string, string>>;
  readonly selectors?: readonly string[];
}

const accented: Readonly<Record<string, string>> = {
  A: 'Å',
  a: 'å',
  B: 'Ɓ',
  b: 'ƀ',
  C: 'Ç',
  c: 'ç',
  D: 'Ð',
  d: 'ð',
  E: 'É',
  e: 'é',
  F: 'Ƒ',
  f: 'ƒ',
  G: 'Ĝ',
  g: 'ĝ',
  H: 'Ĥ',
  h: 'ĥ',
  I: 'Î',
  i: 'î',
  J: 'Ĵ',
  j: 'ĵ',
  K: 'Ķ',
  k: 'ķ',
  L: 'Ļ',
  l: 'ļ',
  M: 'Ṁ',
  m: 'ɱ',
  N: 'Ñ',
  n: 'ñ',
  O: 'Ö',
  o: 'ö',
  P: 'Þ',
  p: 'þ',
  Q: 'Ǫ',
  q: 'ǫ',
  R: 'Ŕ',
  r: 'ŕ',
  S: 'Š',
  s: 'š',
  T: 'Ţ',
  t: 'ţ',
  U: 'Û',
  u: 'û',
  V: 'Ṽ',
  v: 'ṽ',
  W: 'Ŵ',
  w: 'ŵ',
  X: 'Ẋ',
  x: 'ẋ',
  Y: 'Ý',
  y: 'ý',
  Z: 'Ž',
  z: 'ž',
};

const vowels = new Set('AEIOUaeiou');

const placeholder = /^\{[^\{\}]*\}$/v;

// Splits text into what a reader sees as single characters, so a letter with
// a combining accent or an emoji stays whole.
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/**
A pattern in the pseudo-locale: every letter accented, every vowel doubled, so
the text runs about a third longer, as translations often do, and the whole
wrapped in brackets, so text that gets cut off shows. Placeholders such as
`{name}` stay as they are.
*/
export function pseudoLocalize(pattern: string): string {
  const parts = pattern.split(/(\{[^\{\}]*\})/v);
  const text = parts
    .map((part) => (placeholder.test(part) ? part : pseudoLetters(part)))
    .join('');
  return `[${text}]`;
}

/**
Every message of `messages` in the pseudo-locale, under the same names.
*/
export function pseudoLocalizeMessages(messages: MessageFile): MessageFile {
  return Object.fromEntries(
    Object.entries(messages).map(([name, message]) => [
      name,
      name === '$schema' ? message : pseudoLocalizeMessage(message),
    ]),
  );
}

function pseudoLetters(text: string): string {
  return Array.from(graphemes.segment(text), ({ segment }) => {
    const replacement = accented[segment] ?? segment;
    return vowels.has(segment) ? `${replacement}${replacement}` : replacement;
  }).join('');
}

function pseudoLocalizeMessage(message: Message): Message {
  if (typeof message === 'string') {
    return pseudoLocalize(message);
  }
  return message.map((variant) => ({
    ...variant,
    match: Object.fromEntries(
      Object.entries(variant.match).map(([selector, pattern]) => [
        selector,
        pseudoLocalize(pattern),
      ]),
    ),
  }));
}
