import eslintComments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import eslintReact from '@eslint-react/eslint-plugin';
import eslint from '@eslint/js';
import json from '@eslint/json';
import markdown from '@eslint/markdown';
import paraglide from '@inlang/paraglide-js/eslint';
import query from '@tanstack/eslint-plugin-query';
import router from '@tanstack/eslint-plugin-router';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import { createConfig } from 'eslint-plugin-boundaries/config';
import functional from 'eslint-plugin-functional';
import i18next from 'eslint-plugin-i18next';
import jsdoc from 'eslint-plugin-jsdoc';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import packageJson from 'eslint-plugin-package-json';
import perfectionist from 'eslint-plugin-perfectionist';
import playwright from 'eslint-plugin-playwright';
import { configs as pnpm } from 'eslint-plugin-pnpm';
import reactHooks from 'eslint-plugin-react-hooks';
import regexp from 'eslint-plugin-regexp';
import storybook from 'eslint-plugin-storybook';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config';
import path from 'node:path';
import tseslint from 'typescript-eslint';

// camelCase by default and PascalCase for types. A module-level constant may be
// PascalCase too, for an enum-like object such as HttpStatus, whose members are
// UPPER_CASE, or UPPER_CASE itself, the shape a named number may take. Other
// property names follow what they mirror: environment variables, error codes,
// worker task names, and quoted HTTP headers.
const namingConvention = [
  { format: ['camelCase'], selector: 'default' },
  { format: ['PascalCase'], selector: 'typeLike' },
  {
    format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
    modifiers: ['const', 'global'],
    selector: 'variable',
  },
  {
    format: ['camelCase'],
    leadingUnderscore: 'allow',
    selector: 'parameter',
  },
  { format: ['camelCase', 'PascalCase'], selector: 'import' },
  {
    format: ['camelCase', 'UPPER_CASE', 'snake_case'],
    selector: ['objectLiteralMethod', 'objectLiteralProperty', 'typeProperty'],
  },
  {
    // An empty list skips the format check, for names that need quotes.
    format: [],
    modifiers: ['requiresQuotes'],
    selector: ['objectLiteralMethod', 'objectLiteralProperty', 'typeProperty'],
  },
];

/**
 * Every rule of eslint-plugin-react-hooks that isn't deprecated, at error, so a
 * rule that an update adds is on from the start.
 */
const reactHooksRules = Object.fromEntries(
  Object.entries(reactHooks.rules)
    .filter(
      ([, { meta = {} }]) =>
        !('deprecated' in meta) || meta.deprecated === false,
    )
    .map(([name]) => [`react-hooks/${name}`, 'error'] as const),
);

/** One config object of the array that `defineConfig` returns. */
type Config = ReturnType<typeof defineConfig>[number];

/**
 * `config` with every rule that it runs as a warning raised to an error. Some
 * presets ship rules as warnings, and here every rule is an error: a warning is
 * easy to scroll past, and `--max-warnings 0` fails the lint on one anyway.
 */
function raiseWarnings(config: Config): Config {
  if (config.rules === undefined) {
    return config;
  }
  // A rule's severity, with its options if it has any.
  type RuleEntry = NonNullable<Config['rules']>[string];
  const rules = Object.entries(config.rules).map(
    ([name, entry]): [string, RuleEntry] => {
      if (entry === 'warn' || entry === 1) {
        return [name, 'error'];
      }
      if (
        typeof entry === 'object' &&
        (entry[0] === 'warn' || entry[0] === 1)
      ) {
        const [, ...options] = entry;
        return [name, ['error', ...options]];
      }
      return [name, entry];
    },
  );
  return { ...config, rules: Object.fromEntries(rules) };
}

// The outside packages that each app's code may import anywhere: the
// frameworks it is written in, which a seam would only repeat, and the
// workspace's own packages, each the seam for the libraries it wraps. Any other
// package comes in through a seam: a folder in src/lib, or src/components/ui
// for the UI kit (ADR 0018). A new one gets a seam, or a line here, in the pull
// request that brings it.
const frameworks = {
  api: [
    '@dubbddb/contracts',
    '@dubbddb/db',
    '@dubbddb/graph',
    '@fastify/cors',
    '@fastify/helmet',
    '@fastify/rate-limit',
    '@fastify/swagger',
    'fastify',
    'fastify-type-provider-zod',
    'zod',
  ],
  web: [
    '@dubbddb/contracts',
    '@tanstack/react-query',
    '@tanstack/react-router',
    '@tanstack/react-router-ssr-query',
    '@tanstack/react-start',
    'react',
    'react-dom',
    'zod',
  ],
};

// The tools that run tests, which only tests, stories, and the helpers in
// src/testing import.
const testTools = [
  '@dubbddb/testing',
  '@testing-library/jest-dom',
  '@testing-library/react',
  'msw',
  'storybook',
  'vitest',
];

/**
 * The policies that keep an app's outside packages in its seams (ADR 0018). The
 * last policy that matches an import decides, so the first refuses every
 * outside package, and the rest allow Node's own modules and `allowed`
 * anywhere, and any package in a seam, but the test tools only in tests, which
 * include the web app's stories (ADR 0021).
 */
function seamPolicies(allowed: readonly string[]) {
  return [
    {
      disallow: { to: { module: { origin: 'external' } } },
      message:
        '{{ to.module.source }} is an outside package: import it through a seam in src/lib or src/components/ui, or add it to the frameworks in eslint.config.ts (ADR 0018).',
    },
    { allow: { to: { module: { origin: 'core' } } } },
    { allow: { to: { module: { origin: 'external', source: [...allowed] } } } },
    {
      allow: { to: { module: { origin: 'external' } } },
      from: { element: { type: 'seam' } },
    },
    {
      disallow: { to: { module: { origin: 'external', source: testTools } } },
      message:
        '{{ to.module.source }} runs tests, so only tests, stories, and the helpers in src/testing import it (ADR 0018).',
    },
    {
      allow: { to: { module: { origin: 'external', source: testTools } } },
      from: [
        { file: { categories: 'test' } },
        { element: { type: 'testing' } },
      ],
    },
  ];
}

/**
 * Every rule of `@vitest/eslint-plugin` that isn't deprecated, at error, so a
 * rule that an update adds is on from the start.
 */
const vitestRules = Object.fromEntries(
  Object.entries(vitest.rules)
    .filter(
      ([, { meta = {} }]) =>
        !('deprecated' in meta) || meta.deprecated === false,
    )
    .map(([name]) => [`vitest/${name}`, 'error'] as const),
);

/**
 * Library types that the code passes around and calls methods on, which count
 * as read-only: what they hold is the library's to change, through its own
 * methods, never the code's through an assignment.
 */
const readonlyLibraryTypes = [
  // The database client and its transactions.
  { from: 'package', name: ['Kysely', 'Transaction'], package: 'kysely' },
  // The Fastify app, and `App`, the API's name for it as the API sets it up.
  { from: 'package', name: ['App', 'FastifyInstance'], package: 'fastify' },
  // The Neo4j driver.
  { from: 'package', name: ['Driver'], package: 'neo4j-driver' },
  // TanStack's router, and `AppRouter`, the web app's name for it.
  {
    from: 'package',
    name: ['AppRouter', 'RouterCore'],
    package: '@tanstack/router-core',
  },
] as const;

/**
 * The other library and platform types that parameters take, which count as
 * read-only too: a function reads them, or calls their own methods, and never
 * assigns to them. typescript-eslint matches each by its own name and the
 * package that declares it.
 */
const readonlyParameterTypes = [
  // Fastify's request, reply, errors, and logger, as hooks and handlers
  // receive them.
  {
    from: 'package',
    name: [
      'ConnectionError',
      'FastifyBaseLogger',
      'FastifyError',
      'FastifyReply',
      'FastifyRequest',
    ],
    package: 'fastify',
  },
  // graphile-worker's logger, which the graph worker passes on to it.
  { from: 'package', name: ['Logger'], package: 'graphile-worker' },
  // Zod's schemas.
  {
    from: 'package',
    name: ['$ZodType', 'ZodDiscriminatedUnion', 'ZodObject', 'ZodType'],
    package: 'zod',
  },
  // Sentry's integrations, and the options that its SDKs start with.
  {
    from: 'package',
    name: ['CoreOptions', 'Integration'],
    package: '@sentry/core',
  },
  { from: 'package', name: ['NodeOptions'], package: '@sentry/node' },
  // TanStack Query's client.
  { from: 'package', name: ['QueryClient'], package: '@tanstack/query-core' },
  // React's nodes and elements, and Testing Library's options for rendering.
  { from: 'package', name: ['Element', 'ReactNode'], package: '@types/react' },
  {
    from: 'package',
    name: ['RenderOptions'],
    package: '@testing-library/react',
  },
  // msw's response bodies, Vitest's test project, and Playwright's page.
  { from: 'package', name: ['JsonBodyType'], package: 'msw' },
  { from: 'package', name: ['TestProject'], package: 'vitest' },
  { from: 'package', name: ['Page'], package: 'playwright-core' },
  // ESLint's config objects, which this file builds.
  { from: 'package', name: ['ConfigObject'], package: '@eslint/core' },
  // The platform's errors, promises, bytes, and the browser's events and
  // elements. A date counts as a value, whose setters the code never calls.
  // Iterables, read-only maps and sets, and template strings are read-only
  // but for their methods, which typescript-eslint counts as mutable.
  {
    from: 'lib',
    name: [
      'Date',
      'Error',
      'ErrorEvent',
      'ErrorOptions',
      'HTMLElement',
      'Iterable',
      'Promise',
      'PromiseRejectionEvent',
      'ReadonlyMap',
      'ReadonlySet',
      'TemplateStringsArray',
      'Uint8Array',
    ],
  },
  // Requests, responses, abort signals, sockets, URLs, URL patterns, and
  // buffers, as Node's types declare them for both apps. A URL counts as a
  // value, whose parts the code never sets.
  {
    from: 'package',
    name: [
      'AbortSignal',
      'Buffer',
      'Request',
      'Response',
      'Socket',
      'URL',
      'URLPattern',
    ],
    package: '@types/node',
  },
] as const;

export default defineConfig(
  // Anything git ignores, ESLint ignores too.
  includeIgnoreFile(path.resolve(import.meta.dirname, '.gitignore')),
  globalIgnores([
    // kysely-codegen writes this file. Instead of linting it, a test checks
    // that it matches the migrated schema, and TypeScript still checks it in
    // full.
    'packages/db/src/schema.ts',
    // TanStack Router writes the route tree as the routes change, and the
    // route files it lists are linted on their own.
    'apps/web/src/app/routeTree.gen.ts',
  ]),
  {
    // A disable comment or inline config that no longer does anything fails
    // the lint instead of lingering.
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },
  {
    extends: [
      eslint.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      unicorn.configs.all,
      perfectionist.configs['recommended-natural'],
      regexp.configs.all,
      eslintComments.recommended,
    ],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Every disable comment has to say why: `-- reason`.
      '@eslint-community/eslint-comments/require-description': 'error',

      // typescript-eslint rules that the strict and stylistic presets leave
      // off, and stricter options for some that they turn on.

      // A method that never uses `this` belongs outside the class, or is
      // static.
      '@typescript-eslint/class-methods-use-this': 'error',
      '@typescript-eslint/consistent-return': 'error',
      // No `as` but `as const`: satisfies, an annotation, or a type guard
      // proves a type instead of asserting it.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/default-param-last': 'error',
      // Exports state their types in full, also for a function that returns a
      // function or an `as const` value, or that is assigned to a typed
      // variable.
      '@typescript-eslint/explicit-module-boundary-types': [
        'error',
        {
          allowDirectConstAssertionInArrowFunctions: false,
          allowHigherOrderFunctions: false,
          allowTypedFunctionExpressions: false,
        },
      ],
      // Past three parameters, an options object names each value.
      '@typescript-eslint/max-params': ['error', { max: 3 }],
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/naming-convention': ['error', ...namingConvention],
      // String() and a template literal print an object as [object Object],
      // whether its type says object or unknown.
      '@typescript-eslint/no-base-to-string': ['error', { checkUnknown: true }],
      // Any thenable, not only a Promise, is awaited or handled, and `void`
      // doesn't count, since it says nothing of why. A call that is safe to
      // leave is named here instead, with the reason.
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            // Fastify's reply setters only set the reply's state, and return
            // the reply, a thenable that settles once it's sent.
            {
              from: 'package',
              name: [
                'code',
                'header',
                'headers',
                'removeHeader',
                'status',
                'type',
              ],
              package: 'fastify',
            },
            // TanStack Router's navigate settles once the route has loaded,
            // and a loader that fails shows the route's error component.
            {
              from: 'package',
              name: 'UseNavigateResult',
              package: '@tanstack/router-core',
            },
            // The browser's monitoring loads Sentry's SDK once the page is
            // idle, and catches a failed import itself.
            {
              from: 'file',
              name: 'loadSdk',
              path: 'apps/web/src/lib/monitoring/browser.ts',
            },
            // A sign-in code's email goes out without Better Auth waiting for
            // it, and its sender reports a failure itself.
            {
              from: 'file',
              name: 'sendCode',
              path: 'apps/api/src/sign-in-mail.ts',
            },
          ],
          checkThenables: true,
          ignoreVoid: false,
        },
      ],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-loop-func': 'error',
      // A number gets a name: a const, or the key of an object literal. Only
      // -1, 0, and 1 go without, since `.at(-1)` is the last element.
      '@typescript-eslint/no-magic-numbers': [
        'error',
        { enforceConst: true, ignore: [-1, 0, 1] },
      ],
      // A name can't repeat one from an outer scope, even one declared further
      // down, nor a type's: the inner one hides it. A parameter's name inside
      // a function type binds nothing at run time, so it may.
      '@typescript-eslint/no-shadow': [
        'error',
        { hoist: 'all', ignoreTypeValueShadow: false },
      ],
      // A nullable boolean gets its default from ??, as in `done ?? false`,
      // the one form that strict-boolean-expressions also accepts, rather than
      // from a comparison with true or false.
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': [
        'error',
        {
          allowComparingNullableBooleansToFalse: false,
          allowComparingNullableBooleansToTrue: false,
        },
      ],
      // A type guard called on a value whose type already settles it is an
      // unnecessary condition too.
      '@typescript-eslint/no-unnecessary-condition': [
        'error',
        { checkTypePredicates: true },
      ],
      '@typescript-eslint/no-unnecessary-qualifier': 'error',
      // `as const` counts as unnecessary too on a literal that already has its
      // literal type.
      '@typescript-eslint/no-unnecessary-type-assertion': [
        'error',
        { checkLiteralConstAssertions: true },
      ],
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      // Every parameter is checked. One that has to stay for its position is
      // named with a leading underscore, and that name fails once the
      // parameter is used. Nothing else gets the underscore: a catch clause
      // can drop its binding, an array pattern can skip an element, and an
      // unused variable can go.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { args: 'all', argsIgnorePattern: '^_', reportUsedIgnorePattern: true },
      ],
      '@typescript-eslint/no-useless-empty-export': 'error',
      // Only an Error is thrown, and a value typed any or unknown isn't taken
      // to be one. A caught value can still be rethrown as it is.
      '@typescript-eslint/only-throw-error': [
        'error',
        { allowThrowingAny: false, allowThrowingUnknown: false },
      ],
      // ?? rather than || supplies a default, inside conditions too.
      '@typescript-eslint/prefer-nullish-coalescing': [
        'error',
        { ignoreConditionalTests: false },
      ],
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/promise-function-async': 'error',
      // An async function awaits a promise it returns, so it stays in the
      // stack trace if the promise rejects, and a `try` around it catches that.
      '@typescript-eslint/return-await': ['error', 'always'],
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        { allowNullableObject: false, allowNumber: false, allowString: false },
      ],
      '@typescript-eslint/strict-void-return': 'error',
      // A switch over a union handles every member explicitly, so adding a
      // member is a type error until each switch handles it.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        {
          allowDefaultCaseForExhaustiveSwitch: false,
          considerDefaultExhaustiveForUnions: false,
          requireDefaultForNonUnion: true,
        },
      ],

      // Core rules that `eslint:recommended` leaves off.

      // A setter has a getter, in classes, object literals, and TypeScript
      // types alike.
      'accessor-pairs': ['error', { enforceForTSTypes: true }],
      // A callback whose result is used returns one, and a forEach callback
      // returns nothing.
      'array-callback-return': ['error', { checkForEach: true }],
      // A function's cyclomatic complexity is at most 10, with each case of a
      // switch counted. This rule, like every other, is broken at one site
      // only, a line or a function, and never for a file or the whole
      // repository. The directive names the rule and gives the reason after
      // ` -- `. A reason that needs several lines goes in an eslint-disable
      // block comment, with an eslint-enable comment after the site.
      // Performance is a reason, and such an override cites the benchmark that
      // shows it.
      complexity: ['error', { max: 10, variant: 'classic' }],
      'default-case-last': 'error',
      eqeqeq: ['error', 'always'],
      // A getter comes right before its setter, in TypeScript types too.
      'grouped-accessor-pairs': [
        'error',
        'getBeforeSet',
        { enforceForTSTypes: true },
      ],
      'guard-for-in': 'error',
      // unicorn/logical-assignment-operators, below, runs in its place, with
      // the same options, so the two never report the same line twice.
      'logical-assignment-operators': 'off',
      'max-classes-per-file': ['error', { max: 1 }],
      // Nesting is capped beside complexity: blocks at three levels deep, and
      // callbacks at four, counting those passed to a constructor, as in new
      // Promise(). Like complexity, these give way only at one site.
      'max-depth': ['error', { max: 3 }],
      'max-nested-callbacks': [
        'error',
        { checkConstructorCallCallbacks: true, max: 4 },
      ],
      'no-alert': 'error',
      // Steps that must run one at a time go through inOrder from @dubbddb/db,
      // which holds this rule's only override and says at each call site that
      // the order matters. Steps that can overlap run with Promise.all.
      'no-await-in-loop': 'error',
      'no-caller': 'error',
      'no-console': 'error',
      'no-constructor-return': 'error',
      // One statement imports from a module, and one re-exports from it, apart
      // from an `import type` beside the import of its values, the form that
      // consistent-type-imports writes.
      'no-duplicate-imports': [
        'error',
        { allowSeparateTypeImports: true, includeExports: true },
      ],
      'no-else-return': ['error', { allowElseIf: false }],
      'no-eval': 'error',
      'no-extend-native': 'error',
      'no-extra-bind': 'error',
      'no-implicit-coercion': 'error',
      'no-iterator': 'error',
      'no-labels': 'error',
      'no-lone-blocks': 'error',
      'no-lonely-if': 'error',
      'no-multi-assign': 'error',
      'no-multi-str': 'error',
      // unicorn's preset turns this off for its own version, which allows a
      // ternary nested in parentheses; eslint-config-prettier then turns that
      // one off, since Prettier removes the parentheses.
      'no-nested-ternary': 'error',
      'no-new': 'error',
      'no-new-wrappers': 'error',
      'no-object-constructor': 'error',
      'no-octal-escape': 'error',
      'no-param-reassign': ['error', { props: true }],
      'no-promise-executor-return': 'error',
      'no-proto': 'error',
      // Types are imported and exported in statements of their own, as
      // typescript-eslint's fixes write them. Its rules also accept braces that
      // mix types with values, so this one doesn't.
      'no-restricted-syntax': [
        'error',
        {
          message:
            'Import types in a statement of their own: import type { ... }.',
          selector:
            'ImportDeclaration[importKind!="type"] > ImportSpecifier[importKind="type"]',
        },
        {
          message:
            'Export types in a statement of their own: export type { ... }.',
          selector:
            'ExportNamedDeclaration[exportKind!="type"] > ExportSpecifier[exportKind="type"]',
        },
      ],
      'no-return-assign': ['error', 'always'],
      'no-script-url': 'error',
      'no-self-compare': 'error',
      'no-sequences': 'error',
      'no-template-curly-in-string': 'error',
      'no-undef-init': 'error',
      'no-unmodified-loop-condition': 'error',
      'no-unneeded-ternary': ['error', { defaultAssignment: false }],
      'no-unreachable-loop': 'error',
      'no-useless-call': 'error',
      'no-useless-computed-key': 'error',
      'no-useless-concat': 'error',
      'no-useless-rename': 'error',
      'no-useless-return': 'error',
      'object-shorthand': 'error',
      'operator-assignment': 'error',
      // Side effects come first, in the order written, then packages, parents,
      // and siblings, with a blank line between the groups. A module's types
      // come right before its values.
      'perfectionist/sort-imports': [
        'error',
        {
          fallbackSort: { type: 'type-import-first' },
          groups: [
            ['side-effect', 'side-effect-style'],
            ['builtin', 'external'],
            'internal',
            'parent',
            ['sibling', 'index'],
            'ts-equals-import',
            'unknown',
          ],
          order: 'asc',
          type: 'natural',
        },
      ],
      // A callback is an arrow function, even one that uses `this`.
      'prefer-arrow-callback': ['error', { allowUnboundThis: false }],
      'prefer-exponentiation-operator': 'error',
      'prefer-numeric-literals': 'error',
      'prefer-object-has-own': 'error',
      'prefer-object-spread': 'error',
      // eslint-plugin-regexp's full set turns this on; RegExp() around a regex
      // literal is redundant too.
      'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
      'prefer-template': 'error',
      radix: 'error',
      // A character that could be escaped either way is escaped as \u{A9},
      // never as \xA9, as unicorn/prefer-unicode-code-point-escapes asks. At
      // its default, this rule asks for \xA9 instead, so neither form passed.
      'regexp/hexadecimal-escape': ['error', 'never'],
      // An escape's digits are uppercase, as unicorn/escape-case asks. This
      // rule also reads a pattern passed to RegExp() as a string, where that
      // one sees only text.
      'regexp/letter-case': [
        'error',
        { hexadecimalEscape: 'uppercase', unicodeEscape: 'uppercase' },
      ],
      // Every regular expression uses the v flag, Unicode sets mode, which
      // also checks its syntax more strictly than the u flag.
      'require-unicode-regexp': ['error', { requireFlag: 'v' }],
      'symbol-description': 'error',
      'unicode-bom': 'error',

      // Names in comments keep their own spelling, as GitHub does, and a name
      // that means code goes in backticks, which the rule skips. git here is
      // the command. A comment line indented past its one space is a command
      // to run, as an indented block is code in Markdown.
      'unicorn/comment-content': [
        'error',
        { ignore: [/^ {3}.*/v], replacements: { '\\bgit\\b': false } },
      ],
      // A TODO names its issue, as in TODO(#123), so the work it marks can be
      // found and closed. A bare one fails, as does any other marker of work
      // left to do.
      'unicorn/expiring-todo-comments': [
        'error',
        { allowWarningComments: false, ignore: [/\(#\d+\)/v] },
      ],
      // unicorn's version of the core rule, which stays off above. It also
      // asks for an if statement that only assigns to be an assignment.
      'unicorn/logical-assignment-operators': [
        'error',
        'always',
        { enforceForIfStatements: true },
      ],
      // Neo4j is a name, not an abbreviation. Without this exception the rule
      // reads its "j" as short for "index" in file and identifier names.
      'unicorn/name-replacements': ['error', { ignore: [/neo4j/iv] }],
      // Every number of four digits or more is grouped in threes, as in 1_000,
      // where the preset starts at five digits. Hexadecimal digits group in
      // fours, so a code point keeps the digits it has after U+, as in 0xd800,
      // and only a longer value takes a separator, as in 0x10_ffff.
      'unicorn/numeric-separators-style': [
        'error',
        {
          hexadecimal: { groupLength: 4 },
          number: { groupLength: 3, minimumDigits: 4 },
        },
      ],
      // A doc comment that fits on one line stays on one line, as TSDoc's form
      // has it. A longer one keeps ` * ` before each line (below).
      'unicorn/single-line-block-comment-style': ['error', 'single-line'],
      // A try block branches at most twice, so it's plain what it guards. The
      // rule's own limit, 1, allows no branch, not even a ??.
      'unicorn/try-complexity': ['error', { max: 3 }],
      yoda: 'error',
    },
  },
  {
    // unicorn's full set is on, so a rule that an update adds is on from the
    // start. These don't fit this code.
    files: ['**/*.{ts,tsx}'],
    rules: {
      // Asks for braces and a return once an arrow function's body spans
      // lines, which Prettier decides.
      'unicorn/consistent-arrow-return-style': 'off',
      // Orders a class's members its own way, while perfectionist's
      // sort-classes sets the order classes follow, so a class that mixes
      // static, private, and public members can't pass both.
      'unicorn/consistent-class-member-order': 'off',
      // Holds every name to one pattern, where naming-convention, above, has a
      // format for each kind of name.
      'unicorn/id-match': 'off',
      // Doc comments take TSDoc's form, with ` * ` before each line of a longer
      // one, which this rule removes. Without it, TypeScript drops a line's
      // own leading *, as a Markdown list item has, from what an editor shows.
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // A package's index.ts re-exports what the package offers, and
      // src/components/ui the UI kit (ADR 0018).
      'unicorn/no-barrel-files': 'off',
      // Reports the DOM's own names, such as className.
      'unicorn/no-keyword-prefix': 'off',
      // Comments here are wrapped by hand.
      'unicorn/no-manually-wrapped-comments': 'off',
      // Asks for a variable between a new object and the one thing read from
      // it, as in `new Date().toISOString()`.
      'unicorn/no-unreadable-new-expression': 'off',
      // Node 26 has what these ask for, but TypeScript checks the code against
      // ES2025, which doesn't describe it, and the web app's browsers don't all
      // have it.
      'unicorn/prefer-error-is-error': 'off',
      'unicorn/prefer-iterator-concat': 'off',
      'unicorn/prefer-temporal': 'off',
      'unicorn/prefer-uint8array-base64': 'off',
      'unicorn/prefer-uint8array-hex': 'off',
    },
  },
  {
    // Code that runs in browsers: the web app, and the contracts it shares with
    // the API. `await using`, iterator helpers such as toArray(), and
    // RegExp.escape() are beyond the browsers that the web app's build targets
    // (ES2024).
    files: ['apps/web/**/*.{ts,tsx}', 'packages/contracts/**/*.ts'],
    rules: {
      'unicorn/prefer-dispose': 'off',
      'unicorn/prefer-iterator-to-array': 'off',
      'unicorn/prefer-regexp-escape': 'off',
    },
  },
  {
    // eslint-plugin-regexp's full set is on too, so a rule that an update adds
    // is on from the start. These two would report a missing v flag a second
    // time, after the core require-unicode-regexp, which already requires it.
    files: ['**/*.{ts,tsx}'],
    rules: {
      'regexp/require-unicode-regexp': 'off',
      'regexp/require-unicode-sets-regexp': 'off',
    },
  },
  {
    // Every type the code declares, and every parameter's type, is read-only
    // all the way down, so nothing can change a value through it, and a
    // function can't change what its caller passed in. The other rules of
    // eslint-plugin-functional ask for a functional style, without statements,
    // loops, classes, or exceptions, that this code doesn't follow.
    files: ['**/*.{ts,tsx}'],
    plugins: { functional },
    rules: {
      // A callback's parameters keep the types that a library's signature
      // gives them.
      '@typescript-eslint/prefer-readonly-parameter-types': [
        'error',
        {
          allow: [...readonlyLibraryTypes, ...readonlyParameterTypes],
          ignoreInferredTypes: true,
        },
      ],
      'functional/type-declaration-immutability': [
        'error',
        {
          // A library's types under the code's own names, whose shape is the
          // library's to set.
          ignoreIdentifierPattern: [
            // ESLint's config and its rules' entries.
            '^Config$',
            '^RuleEntry$',
            // Fastify's route config, which its plugins add their own options
            // to.
            '^FastifyContextConfig$',
            // The schema that kysely-codegen writes from the migrations.
            '^Database$',
            // Sentry's integrations and the options its SDK takes.
            '^Integrations$',
            '^SentryOptions$',
          ],
          rules: [
            {
              comparator: 'AtLeast',
              identifiers: '.+',
              immutability: 'ReadonlyDeep',
            },
          ],
        },
      ],
    },
    settings: {
      // The types in `readonlyLibraryTypes` count as read-only here too.
      // functional matches a type by its text, which can be qualified, as in
      // `import("…").Kysely<DB>`, so each name allows a qualifier and type
      // arguments, where typescript-eslint, above, matches a type's own name.
      immutability: {
        overrides: readonlyLibraryTypes.flatMap(({ name, ...location }) =>
          name.map((typeName) => ({
            to: 'ReadonlyDeep',
            type: {
              ...location,
              pattern: new RegExp(
                String.raw`(?:^|\.)${typeName}(?:<.+>)?$`,
                'v',
              ),
            },
          })),
        ),
      },
    },
  },
  {
    // eslint-plugin-jsdoc's rules for TypeScript are on too, so a rule that an
    // update adds is on from the start, with TSDoc's @typeParam in place of
    // JSDoc's @template. The rules below that are off don't fit this code.
    extends: [jsdoc.configs['flat/all-typescript-error']],
    files: ['**/*.{ts,tsx}'],
    rules: {
      // Reads the indented lines of a Markdown list item in a doc comment as
      // stray indentation.
      'jsdoc/check-indentation': 'off',
      // A line comment explains the code after it, and a doc comment describes
      // what a module offers, so turning one into the other takes a judgment
      // that the fix can't make.
      'jsdoc/convert-to-jsdoc-comments': 'off',
      // Asks for a blank line before each doc comment of more than one line,
      // where an interface's members sit together.
      'jsdoc/lines-before-block': 'off',
      // Reads a name that starts in lowercase after a full stop, such as jsdom
      // or knip, as a sentence that starts in lowercase.
      'jsdoc/require-description-complete-sentence': 'off',
      // Asks for an example on each function. The packages serve the two apps,
      // and the tests show how each function is called.
      'jsdoc/require-example': 'off',
      // Asks for a @file comment heading each file, where its name and folder
      // say what it holds.
      'jsdoc/require-file-overview': 'off',
      // Every export is described, whatever its kind, so an editor shows what
      // it is wherever it's used. Function declarations are checked without
      // being listed.
      'jsdoc/require-jsdoc': [
        'error',
        {
          contexts: [
            'ArrowFunctionExpression',
            'ClassDeclaration',
            'FunctionExpression',
            'MethodDefinition',
            'TSEnumDeclaration',
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
          ],
          publicOnly: true,
        },
      ],
      // Asks for a tag on each parameter, which the doc comments describe in
      // their prose, beside the types that TypeScript checks.
      'jsdoc/require-param': 'off',
      // Asks for a tag on each way a promise rejects, which the doc comments
      // describe in their prose.
      'jsdoc/require-rejects': 'off',
      // Asks for a tag on each result, which the doc comments describe in their
      // prose, beside the types that TypeScript checks.
      'jsdoc/require-returns': 'off',
      // Asks for a tag on each type parameter, which the doc comments describe
      // in their prose, beside the types that TypeScript checks.
      'jsdoc/require-template': 'off',
      // Asks for a tag on each error thrown, which the doc comments describe in
      // their prose.
      'jsdoc/require-throws': 'off',
      // Asks for a tag on what a generator yields, which the doc comments
      // describe in their prose, beside the types that TypeScript checks.
      'jsdoc/require-yields': 'off',
    },
    settings: {
      jsdoc: {
        mode: 'typescript',
        tagNamePreference: { template: 'typeParam' },
      },
    },
  },
  {
    // A merged migration never changes (packages/db/migrations/README.md), so
    // these two keep the loops and the type imports they were merged with.
    // Later migrations follow the rules.
    files: [
      'packages/db/migrations/0001-catalog.ts',
      'packages/db/migrations/0002-graph-sync.ts',
    ],
    rules: { 'no-await-in-loop': 'off', 'no-restricted-syntax': 'off' },
  },
  {
    // The three migrations merged before every export needed a doc comment
    // keep their `up` without one, since a merged migration never changes.
    // Later migrations describe it.
    files: [
      'packages/db/migrations/0001-catalog.ts',
      'packages/db/migrations/0002-graph-sync.ts',
      'packages/db/migrations/0003-accounts.ts',
    ],
    rules: { 'jsdoc/require-jsdoc': 'off' },
  },
  {
    // The web app's React code: React's own rules, the rules of hooks with the
    // React Compiler's checks, accessibility in JSX, and TanStack Query's and
    // Router's rules.
    extends: [
      eslintReact.configs['strict-type-checked'],
      reactHooks.configs.flat['recommended-latest'],
      jsxA11y.configs.strict,
      query.configs['flat/recommended-strict'],
      router.configs['flat/recommended'],
    ],
    files: ['apps/web/**/*.{ts,tsx}'],
    rules: {
      // The React Compiler's rules come from eslint-plugin-react-hooks, the
      // React team's own. @eslint-react ports them too, and would report each
      // finding a second time.
      '@eslint-react/error-boundaries': 'off',
      '@eslint-react/exhaustive-deps': 'off',
      '@eslint-react/purity': 'off',
      '@eslint-react/rules-of-hooks': 'off',
      '@eslint-react/set-state-in-effect': 'off',
      '@eslint-react/set-state-in-render': 'off',
      '@eslint-react/static-components': 'off',
      '@eslint-react/unsupported-syntax': 'off',
      '@eslint-react/use-memo': 'off',
      // TanStack Router's rules outside its preset.
      '@tanstack/router/no-unselected-router-state': 'error',
      '@tanstack/router/prefer-structural-sharing': 'error',
      // Components are functions named in PascalCase, and JSX needs the same
      // of a variable, a parameter, or a property that holds one, as a
      // module's mock or a story's decorator does. Of two equally specific
      // selectors the first applies, so these come before the shared ones.
      '@typescript-eslint/naming-convention': [
        'error',
        { format: ['camelCase', 'PascalCase'], selector: 'function' },
        {
          format: ['camelCase', 'PascalCase'],
          selector: ['parameter', 'variable'],
          types: ['function'],
        },
        {
          format: ['camelCase', 'PascalCase', 'UPPER_CASE', 'snake_case'],
          selector: 'objectLiteralProperty',
          types: ['function'],
        },
        {
          format: ['camelCase', 'PascalCase', 'UPPER_CASE', 'snake_case'],
          selector: 'objectLiteralMethod',
        },
        ...namingConvention,
      ],
      // TanStack Router's notFound() and redirect() are made to be thrown.
      // This replaces the shared setting, so it repeats the shared options.
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            {
              from: 'package',
              name: ['NotFoundError', 'Redirect'],
              package: '@tanstack/router-core',
            },
          ],
          allowThrowingAny: false,
          allowThrowingUnknown: false,
        },
      ],
      // jsx-a11y's rules outside its strict preset, and one that it turns off.
      'jsx-a11y-x/anchor-ambiguous-text': 'error',
      'jsx-a11y-x/control-has-associated-label': 'error',
      'jsx-a11y-x/lang': 'error',
      'jsx-a11y-x/no-aria-hidden-on-focusable': 'error',
      'jsx-a11y-x/prefer-tag-over-role': 'error',
      // Route options keep the order that TanStack Router's own rule sets,
      // which its types need, rather than the alphabet's.
      'perfectionist/sort-objects': [
        'error',
        {
          type: 'unsorted',
          useConfigurationIf: {
            callingFunctionNamePattern: '^create(?:File|Root)Route',
          },
        },
        { type: 'natural' },
      ],
      ...reactHooksRules,
      // HTML names the encoding `utf-8`, as in `<meta charset="utf-8">`.
      'unicorn/text-encoding-identifier-case': ['error', { withDash: true }],
    },
  },
  {
    // Messages are called by name, so a missing message is a type error and
    // the bundler can drop the ones nothing calls.
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { paraglide },
    rules: {
      'paraglide/no-dynamic-message-access': 'error',
    },
  },
  {
    // UI text comes from messages (ADR 0006): text in JSX, and the attributes
    // that a person reads or hears, such as alt text and labels. Tests sit
    // beside the code (ADR 0018), and stories beside their components (ADR
    // 0021), and the markup they render in place of a component is never shown
    // to a reader.
    files: ['apps/web/src/**/*.tsx'],
    ignores: [
      'apps/web/src/**/__tests__/**',
      'apps/web/src/**/*.stories.tsx',
      'apps/web/src/testing/**',
    ],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          'jsx-attributes': {
            include: [
              'alt',
              'aria-description',
              'aria-label',
              'aria-placeholder',
              'aria-roledescription',
              'aria-valuetext',
              'label',
              'placeholder',
              'title',
            ],
          },
          mode: 'jsx-only',
        },
      ],
    },
  },
  createConfig({
    // The web app's layout (ADR 0011). Shared code imports only shared code, a
    // feature imports only shared code, and the app layer imports both. Imports
    // within one folder go unchecked, and every file in src has to belong to
    // one of these folders. Tests sit in __tests__ folders beside the code they
    // test, and stories beside their components (ADR 0021). Both count as
    // tests, and they alone import the helpers in src/testing, which may import
    // anything in src. The seams in src/lib and src/components/ui are shared
    // code, and the only code that imports outside packages, apart from the
    // frameworks (ADR 0018).
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          checkAllOrigins: true,
          default: 'disallow',
          policies: [
            {
              allow: {
                to: { element: { type: ['feature', 'seam', 'shared'] } },
              },
              from: { element: { type: 'app' } },
            },
            {
              allow: { to: { element: { type: ['seam', 'shared'] } } },
              from: { element: { type: ['feature', 'seam', 'shared'] } },
            },
            {
              allow: { to: { element: { type: 'testing' } } },
              from: { file: { categories: 'test' } },
            },
            {
              allow: {
                to: {
                  element: {
                    type: ['app', 'feature', 'seam', 'shared', 'testing'],
                  },
                },
              },
              from: { element: { type: 'testing' } },
            },
            ...seamPolicies(frameworks.web),
          ],
        },
      ],
      'boundaries/no-unknown-files': 'error',
    },
    settings: {
      'boundaries/elements': [
        { pattern: 'apps/web/src/app', type: 'app' },
        {
          capture: ['feature'],
          pattern: 'apps/web/src/features/*',
          type: 'feature',
        },
        {
          pattern: 'apps/web/src/{components/ui,lib/!(__tests__)}',
          type: 'seam',
        },
        {
          pattern:
            'apps/web/src/{components,config,hooks,lib,messages,styles,utils}',
          type: 'shared',
        },
        { pattern: 'apps/web/src/testing', type: 'testing' },
      ],
      'boundaries/files': [
        { category: 'test', pattern: 'apps/web/src/**/__tests__/**' },
        { category: 'test', pattern: 'apps/web/src/**/*.stories.tsx' },
      ],
      'boundaries/include': ['apps/web/src/**'],
      // Patterns start at the repository's root, whichever folder ESLint runs
      // from.
      'boundaries/root-path': import.meta.dirname,
    },
  }),
  createConfig({
    // The API reaches outside packages only through its seams, in src/lib, and
    // the frameworks (ADR 0018). Tests sit in __tests__ folders beside the code
    // they test, and they alone import the helpers in src/testing.
    files: ['apps/api/src/**/*.ts'],
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          checkAllOrigins: true,
          default: 'disallow',
          policies: [
            {
              allow: { to: { element: { type: 'seam' } } },
              from: { element: { type: ['app', 'seam'] } },
            },
            {
              allow: { to: { element: { type: 'testing' } } },
              from: { file: { categories: 'test' } },
            },
            {
              allow: { to: { element: { type: ['app', 'seam', 'testing'] } } },
              from: { element: { type: 'testing' } },
            },
            ...seamPolicies(frameworks.api),
          ],
        },
      ],
    },
    settings: {
      'boundaries/elements': [
        { pattern: 'apps/api/src/lib/!(__tests__)', type: 'seam' },
        { pattern: 'apps/api/src/testing', type: 'testing' },
        { pattern: 'apps/api/src', type: 'app' },
      ],
      'boundaries/files': [
        { category: 'test', pattern: 'apps/api/src/**/__tests__/**' },
      ],
      'boundaries/include': ['apps/api/src/**'],
      // Patterns start at the repository's root, whichever folder ESLint runs
      // from.
      'boundaries/root-path': import.meta.dirname,
    },
  }),
  // Storybook's recommended rules for the web app's stories and its config.
  storybook.configs['flat/recommended'],
  {
    // The preset turns the rules of hooks off for stories. They stay on: a
    // story whose render needs a hook renders a component of its own (ADR
    // 0021).
    files: ['apps/web/src/**/*.stories.tsx'],
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      // Storybook's rules outside its preset: a story's meta satisfies Meta,
      // and nothing uses storiesOf, Storybook's old way to write stories.
      'storybook/meta-satisfies-type': 'error',
      'storybook/no-stories-of': 'error',
    },
  },
  {
    // The preset checks the addons in Storybook's config only in a .storybook
    // folder at the root, against the package.json in the folder ESLint runs
    // from.
    files: ['apps/web/.storybook/main.ts'],
    rules: {
      'storybook/no-uninstalled-addons': [
        'error',
        {
          packageJsonLocation: path.resolve(
            import.meta.dirname,
            'apps/web/package.json',
          ),
        },
      ],
    },
  },
  {
    // Playwright's recommended rules for the end-to-end tests, and eighteen of
    // its others, which hold what the tests already do.
    extends: [playwright.configs['flat/recommended']],
    files: ['e2e/tests/**/*.spec.ts'],
    rules: {
      'playwright/no-action-timeout': 'error',
      'playwright/no-commented-out-tests': 'error',
      'playwright/no-export': 'error',
      'playwright/no-get-by-title': 'error',
      'playwright/no-magic-timeouts': 'error',
      'playwright/no-slowed-test': 'error',
      'playwright/no-template-literal-title': 'error',
      'playwright/no-test-return-statement': 'error',
      'playwright/prefer-comparison-matcher': 'error',
      'playwright/prefer-ending-with-an-expect': 'error',
      'playwright/prefer-equality-matcher': 'error',
      'playwright/prefer-native-locators': 'error',
      'playwright/prefer-strict-equal': 'error',
      'playwright/prefer-to-be': 'error',
      'playwright/prefer-to-contain': 'error',
      'playwright/require-annotation-reason': 'error',
      'playwright/require-to-pass-timeout': 'error',
      'playwright/require-to-throw-message': 'error',
    },
  },
  {
    // Every Vitest rule, read from the plugin above, but the ones named off
    // below. Of two rules that contradict each other, the one the tests follow
    // stays on.
    files: ['**/*.test.{ts,tsx}', '**/*.test-d.ts'],
    plugins: { vitest },
    rules: {
      ...vitestRules,
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
      // A test has to assert something. expectTypeOf() asserts when the tests
      // are type-checked rather than when they run.
      'vitest/expect-expect': [
        'error',
        { assertFunctionNames: ['assert', 'expect', 'expectTypeOf'] },
      ],
      // A count limit.
      'vitest/max-expects': 'off',
      // The commit hook fails on a focused test rather than taking its .only
      // away.
      'vitest/no-focused-tests': ['error', { fixable: false }],
      // The tests reset stubs and timers in hooks, and require-hook stays on.
      'vitest/no-hooks': 'off',
      // prefer-importing-vitest-globals stays on: the tests import what they
      // use.
      'vitest/no-importing-vitest-globals': 'off',
      // They check nothing without a list.
      'vitest/no-restricted-matchers': 'off',
      'vitest/no-restricted-vi-methods': 'off',
      // Style that rewrites tests without catching a wrong assertion.
      'vitest/padding-around-all': 'off',
      'vitest/padding-around-expect-groups': 'off',
      // The tests write toHaveBeenCalledTimes(1), and prefer-called-times stays
      // on.
      'vitest/prefer-called-once': 'off',
      // Style that rewrites tests without catching a wrong assertion.
      'vitest/prefer-describe-function-title': 'off',
      // It asks each test for what the Vitest config sets once, with
      // expect.requireAssertions.
      'vitest/prefer-expect-assertions': 'off',
      // A describe's title names a route, a header, a component, or a type in
      // its own case, as `GET /health` or `NameList` does. A test's title is a
      // sentence.
      'vitest/prefer-lowercase-title': ['error', { ignore: ['describe'] }],
      // prefer-strict-boolean-matchers is stricter.
      'vitest/prefer-to-be-falsy': 'off',
      'vitest/prefer-to-be-truthy': 'off',
      // It asks each test for the timeout the Vitest config sets once.
      'vitest/require-test-timeout': 'off',
      // Style that rewrites tests without catching a wrong assertion.
      'vitest/require-top-level-describe': 'off',
    },
  },
  {
    extends: [json.configs.recommended, unicorn.configs['recommended-json']],
    files: ['**/*.json'],
    // package.json gets its own parser and rules below.
    ignores: ['**/package.json'],
    language: 'json/json',
    rules: {
      // A block comment, where JSON allows one, takes the form doc comments
      // take in the code.
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      'unicorn/single-line-block-comment-style': ['error', 'single-line'],
    },
  },
  {
    // tsconfig and turbo.json files allow comments.
    files: ['**/tsconfig.json', '**/tsconfig.*.json', '**/turbo.json'],
    language: 'json/jsonc',
  },
  {
    // Test folders are named __tests__ (ADR 0018), which isn't kebab case.
    // Each one sits beside the code it tests, whose files check the folders
    // above it, so the check starts below it; the test files' own names are
    // still checked.
    files: ['**/__tests__/**/*.{ts,tsx}'],
    rules: {
      'unicorn/filename-case': [
        'error',
        { case: 'kebabCase', directoryRoots: [/(?:^|\/)__tests__$/v] },
      ],
    },
  },
  {
    // inlang names each message file for its locale, as in en-XA.json.
    files: ['apps/web/src/**/messages/*.json'],
    rules: {
      'unicorn/filename-case': [
        'error',
        { case: 'kebabCase', ignore: [/^[a-z]{2,3}(?:-[A-Z]{2})?\.json$/v] },
      ],
    },
  },
  packageJson.configs.recommended,
  packageJson.configs.stylistic,
  // Every dependency comes from the pnpm catalog, and the catalog has no
  // unused or duplicate entries.
  pnpm.json,
  pnpm.yaml,
  {
    extends: [
      markdown.configs.recommended,
      unicorn.configs['recommended-markdown'],
    ],
    files: ['**/*.md'],
    language: 'markdown/gfm',
    rules: {
      // Markdown, not HTML, and a table's rows have as many cells as its
      // header.
      'markdown/no-html': 'error',
      'markdown/table-column-count': 'error',
      // GitHub looks for its community files by these uppercase names.
      'unicorn/filename-case': [
        'error',
        {
          case: 'kebabCase',
          ignore: [
            /^(?:CHANGELOG|CODE_OF_CONDUCT|CONTRIBUTING|PULL_REQUEST_TEMPLATE|README|SECURITY)\.md$/v,
          ],
        },
      ],
    },
  },
  {
    // Formatting belongs to Prettier, so turn off every rule it covers.
    extends: [prettier],
    files: ['**/*.{ts,tsx}'],
    rules: {
      // eslint-config-prettier turns curly off too, but its `all` option never
      // conflicts with Prettier: every if, else, and loop body has braces.
      curly: ['error', 'all'],
      // It turns this one off as well, since Prettier formats HTML, CSS,
      // GraphQL, and Markdown templates itself. Prettier leaves these two tags
      // alone.
      'unicorn/template-indent': [
        'error',
        {
          comments: ['indent'],
          functions: [],
          selectors: [],
          tags: ['cypher', 'sql'],
        },
      ],
    },
  },
  {
    // eslint-config-prettier turns Vitest's padding rules off too. These six ask
    // only for a blank line between two statements, which Prettier leaves as it
    // is, so they go back on, as curly does above.
    files: ['**/*.test.{ts,tsx}', '**/*.test-d.ts'],
    rules: {
      'vitest/padding-around-after-all-blocks': 'error',
      'vitest/padding-around-after-each-blocks': 'error',
      'vitest/padding-around-before-all-blocks': 'error',
      'vitest/padding-around-before-each-blocks': 'error',
      'vitest/padding-around-describe-blocks': 'error',
      'vitest/padding-around-test-blocks': 'error',
    },
  },
).map((config) => raiseWarnings(config));
