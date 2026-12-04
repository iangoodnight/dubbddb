import type { Config } from 'prettier';

export default {
  overrides: [
    {
      // GitHub shows every line break in a pull request description, so the
      // template keeps each paragraph and list item on one line.
      files: '.github/PULL_REQUEST_TEMPLATE.md',
      options: { proseWrap: 'never' },
    },
  ],
  printWidth: 80,
  proseWrap: 'always',
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
} satisfies Config;
