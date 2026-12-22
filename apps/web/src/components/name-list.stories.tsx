import preview from '../../.storybook/preview.tsx';

import { NameList } from './name-list.tsx';

const meta = preview.meta({
  component: NameList,
  title: 'Design System/NameList',
});

/**
 * A person's other names, as their page lists them: one in Japanese, whose
 * `lang` lets a screen reader read it in Japanese, and a stage name.
 */
export const Two = meta.story({
  args: {
    names: [
      { id: 'native', language: 'ja', name: 'レン・キャロウェイ' },
      { id: 'stage', language: 'en', name: 'W. Calloway' },
    ],
  },
});

/** A single name, with nothing to join. */
export const One = meta.story({
  args: {
    names: [{ id: 'stage', language: 'en', name: 'W. Calloway' }],
  },
});

/**
 * More names than two, which the locale's list format separates with commas
 * before its last conjunction.
 */
export const Several = meta.story({
  args: {
    names: [
      { id: 'native', language: 'ja', name: 'レン・キャロウェイ' },
      { id: 'romanized', language: 'ja-Latn', name: 'Ren Kyarowei' },
      { id: 'stage', language: 'en', name: 'W. Calloway' },
      { id: 'birth', language: 'en', name: 'Wren Ada Calloway' },
    ],
  },
});
