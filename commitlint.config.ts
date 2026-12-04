import { RuleConfigSeverity, type UserConfig } from '@commitlint/types';

export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // config-conventional only warns about these, and a warning still lets the
    // commit through.
    'body-leading-blank': [RuleConfigSeverity.Error, 'always'],
    'footer-leading-blank': [RuleConfigSeverity.Error, 'always'],
    // The length git and GitHub show on one line.
    'header-max-length': [RuleConfigSeverity.Error, 'always', 72],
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
