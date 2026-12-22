import type { UserConfig } from '@commitlint/types';
import { RuleConfigSeverity } from '@commitlint/types';

/** The longest header, the length git and GitHub show on one line. */
const headerMaxLength = 72;

export default {
  extends: ['@commitlint/config-conventional'],
  // Shown when a message fails; CONTRIBUTING.md explains the commit format.
  helpUrl:
    'https://github.com/iangoodnight/dubbddb/blob/main/CONTRIBUTING.md#commits',
  rules: {
    // config-conventional only warns about these, and a warning still lets the
    // commit through.
    'body-leading-blank': [RuleConfigSeverity.Error, 'always'],
    'footer-leading-blank': [RuleConfigSeverity.Error, 'always'],
    'header-max-length': [RuleConfigSeverity.Error, 'always', headerMaxLength],
    // Every commit names its issue. The convention is a `Refs: #<issue>`
    // trailer, and the rule accepts any `#<issue>` reference. Merges, reverts,
    // and fixups are exempt through commitlint's default ignores.
    'references-empty': [RuleConfigSeverity.Error, 'never'],
    // A scope names one part of the repository.
    'scope-enum': [
      RuleConfigSeverity.Error,
      'always',
      [
        'adr',
        'api',
        'contracts',
        'db',
        'deploy',
        'deps',
        'deps-dev',
        'e2e',
        'graph',
        'infra',
        'release',
        'web',
      ],
    ],
  },
} satisfies UserConfig;
