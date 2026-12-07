import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  appearanceScript,
  applySystemAppearance,
  useSystemAppearance,
} from '../../src/app/appearance.ts';
import { stubColorScheme } from '../support/color-scheme.ts';

function SystemAppearance() {
  useSystemAppearance();
  return <p>Page</p>;
}

const root = document.documentElement;

afterEach(() => {
  vi.unstubAllGlobals();
  root.className = '';
});

describe('applySystemAppearance', () => {
  it('sets the dark class when the system is dark', () => {
    stubColorScheme('dark');
    applySystemAppearance();
    expect(root).toHaveClass('dark');
    expect(root).not.toHaveClass('light');
  });

  it('sets the light class when the system is light', () => {
    stubColorScheme('light');
    applySystemAppearance();
    expect(root).toHaveClass('light');
    expect(root).not.toHaveClass('dark');
  });

  it('works as an inline script, with nothing from outside itself', () => {
    stubColorScheme('dark');
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- The page runs the script's text, so the test runs it the same way.
    const script = new Function(appearanceScript);
    Reflect.apply(script, undefined, []);
    expect(root).toHaveClass('dark');
  });
});

describe('useSystemAppearance', () => {
  it('follows the system when the reader changes it', () => {
    const colorScheme = stubColorScheme('light');
    render(<SystemAppearance />);
    expect(root).toHaveClass('light');

    act(() => {
      colorScheme.change('dark');
    });
    expect(root).toHaveClass('dark');
    expect(root).not.toHaveClass('light');
  });
});
