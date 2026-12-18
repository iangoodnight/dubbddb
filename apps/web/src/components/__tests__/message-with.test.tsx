import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MessageWith } from '../message-with.tsx';

describe('MessageWith', () => {
  it('puts the element where the variable goes', () => {
    const { container } = render(
      <p>
        <MessageWith
          element={<a href="mailto:someone@dubbddb.test">the address</a>}
          message={(email) => `Write to ${email} with a question.`}
        />
      </p>,
    );
    expect(container).toHaveTextContent(
      'Write to the address with a question.',
    );
    expect(screen.getByRole('link', { name: 'the address' })).toHaveAttribute(
      'href',
      'mailto:someone@dubbddb.test',
    );
  });

  it('puts the element first when the variable comes first', () => {
    const { container } = render(
      <p>
        <MessageWith
          element={<b>Today</b>}
          message={(date) => `${date}: open`}
        />
      </p>,
    );
    expect(container).toHaveTextContent(/^Today: open$/v);
  });
});
