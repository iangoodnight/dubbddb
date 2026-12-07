import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NameList } from '../../src/components/name-list.tsx';

const names = [
  { id: 'native', language: 'ja', name: 'レン・キャロウェイ' },
  { id: 'stage', language: 'en', name: 'W. Calloway' },
  { id: 'romanized', language: 'ja-Latn', name: 'Ren Kyarowei' },
];

describe('NameList', () => {
  it("joins the names the way the reader's locale joins a list", () => {
    const { container } = render(<NameList names={names} />);
    expect(container).toHaveTextContent(
      'レン・キャロウェイ, W. Calloway, and Ren Kyarowei',
    );
  });

  it('marks each name with its own language', () => {
    const { container } = render(<NameList names={names} />);
    expect(
      [...container.querySelectorAll('[lang]')].map((element) => [
        element.textContent,
        element.getAttribute('lang'),
      ]),
    ).toStrictEqual([
      ['レン・キャロウェイ', 'ja'],
      ['W. Calloway', 'en'],
      ['Ren Kyarowei', 'ja-Latn'],
    ]);
  });

  it('shows a single name on its own', () => {
    const { container } = render(<NameList names={names.slice(0, 1)} />);
    expect(container).toHaveTextContent(/^レン・キャロウェイ$/v);
  });
});
