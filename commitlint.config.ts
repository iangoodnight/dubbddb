import type { UserConfig } from '@commitlint/types';
import { RuleConfigSeverity } from '@commitlint/types';

/** The longest header, the length git and GitHub show on one line. */
const headerMaxLength = 72;

/** The headers Dependabot writes, as `.github/dependabot.yml` sets them. */
const dependabotHeaders = ['chore(deps): ', 'chore(deps-dev): '];

/** The line that ends every commit Dependabot makes. */
const dependabotSignOff = 'Signed-off-by: dependabot[bot] <support@github.com>';

/**
 * Whether Dependabot made the commit: one of its headers, with its sign-off
 * as the last line. Both have to match, so a commit that a person writes
 * needs the trailer, whatever its header.
 */
const isDependabotCommit = (message: string): boolean =>
  dependabotHeaders.some((header) => message.startsWith(header)) &&
  message.trimEnd().split('\n').at(-1) === dependabotSignOff;

export default {
  extends: ['@commitlint/config-conventional'],
  // Shown when a message fails; CONTRIBUTING.md explains the commit format.
  helpUrl:
    'https://github.com/iangoodnight/dubbddb/blob/main/CONTRIBUTING.md#commits',
  // Dependabot's commits name no issue, so no rule checks them. Merges,
  // reverts, fixups, and a header whose subject is only a version, such as a
  // release's `chore(release): 0.2.0`, are exempt through commitlint's default
  // ignores.
  ignores: [isDependabotCommit],
  rules: {
    // config-conventional only warns about these, and a warning still lets the
    // commit through.
    'body-leading-blank': [RuleConfigSeverity.Error, 'always'],
    'footer-leading-blank': [RuleConfigSeverity.Error, 'always'],
    'header-max-length': [RuleConfigSeverity.Error, 'always', headerMaxLength],
    // Every commit ends with a `refs: #<issue>` trailer that names its issue.
    // This rule asks for an issue reference anywhere in the message, and
    // trailer-exists, below, for the trailer itself.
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
    // The `refs: #<issue>` trailer, in lowercase, among the lines that close
    // the message. references-empty alone also passes `Refs: #12`, or a `#12`
    // mentioned in the body.
    'trailer-exists': [RuleConfigSeverity.Error, 'always', 'refs: #'],
  },
} satisfies UserConfig;
