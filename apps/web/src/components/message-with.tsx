import type { ReactNode } from 'react';

/**
What a message is given for the variable an element replaces: a character from
Unicode's private use area, which no message's own text holds.
*/
const placeholder = '\u{E000}';

/**
A message with an element, such as a link, in place of one of its variables.
`message` renders the message with that variable set to the string it's given,
so each locale's text still decides where in the sentence the element goes.
*/
export function MessageWith({
  element,
  message,
}: {
  readonly element: ReactNode;
  readonly message: (variable: string) => string;
}): React.JSX.Element {
  const [before, ...after] = message(placeholder).split(placeholder);
  return (
    <>
      {before}
      {element}
      {after.join('')}
    </>
  );
}
