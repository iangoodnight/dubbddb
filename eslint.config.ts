import eslintComments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import eslint from '@eslint/js';
import json from '@eslint/json';
import markdown from '@eslint/markdown';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import packageJson from 'eslint-plugin-package-json';
import perfectionist from 'eslint-plugin-perfectionist';
import { configs as pnpm } from 'eslint-plugin-pnpm';
import regexp from 'eslint-plugin-regexp';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config';
import path from 'node:path';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Anything git ignores, ESLint ignores too.
  includeIgnoreFile(path.resolve(import.meta.dirname, '.gitignore')),
  // kysely-codegen writes this file. Instead of linting it, a test checks that
  // it matches the migrated schema, and TypeScript still checks it in full.
  globalIgnores(['packages/db/src/schema.ts']),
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
      unicorn.configs.recommended,
      perfectionist.configs['recommended-natural'],
      regexp.configs.recommended,
      eslintComments.recommended,
    ],
    files: ['**/*.ts'],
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
      // off.
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/default-param-last': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/method-signature-style': 'error',
      // camelCase by default and PascalCase for types. A module-level
      // constant may be PascalCase too, for an enum-like object such as
      // HttpStatus, whose members are UPPER_CASE. Other property names follow
      // what they mirror: environment variables, error codes, worker task
      // names, and quoted HTTP headers.
      '@typescript-eslint/naming-convention': [
        'error',
        { format: ['camelCase'], selector: 'default' },
        { format: ['PascalCase'], selector: 'typeLike' },
        {
          format: ['camelCase', 'PascalCase'],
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
          selector: [
            'objectLiteralMethod',
            'objectLiteralProperty',
            'typeProperty',
          ],
        },
        {
          // An empty list skips the format check, for names that need quotes.
          format: [],
          modifiers: ['requiresQuotes'],
          selector: [
            'objectLiteralMethod',
            'objectLiteralProperty',
            'typeProperty',
          ],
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
      '@typescript-eslint/no-shadow': 'error',
      '@typescript-eslint/no-unnecessary-qualifier': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-useless-empty-export': 'error',
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/promise-function-async': 'error',
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        { allowNullableObject: false, allowNumber: false, allowString: false },
      ],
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

      // Core rules that eslint:recommended leaves off.
      eqeqeq: 'error',
      'logical-assignment-operators': [
        'error',
        'always',
        { enforceForIfStatements: true },
      ],
      'no-console': 'error',
      'no-implicit-coercion': 'error',
      'no-param-reassign': ['error', { props: true }],
      // Work-in-progress markers keep the lint red until they are resolved.
      'no-warning-comments': [
        'error',
        { location: 'anywhere', terms: ['todo', 'fixme'] },
      ],
      'object-shorthand': 'error',
      'prefer-template': 'error',

      // Neo4j is a name, not an abbreviation. Without this exception the rule
      // reads its "j" as short for "index" in file and identifier names.
      'unicorn/name-replacements': ['error', { ignore: [/neo4j/iv] }],
    },
  },
  {
    // Vitest's recommended rules, plus rules that keep a focused or skipped
    // test from passing CI unnoticed.
    extends: [vitest.configs.recommended],
    files: ['**/*.test.ts'],
    rules: {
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
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
    },
  },
  {
    extends: [json.configs.recommended, unicorn.configs['recommended-json']],
    files: ['**/*.json'],
    // package.json gets its own parser and rules below.
    ignores: ['**/package.json'],
    language: 'json/json',
  },
  {
    // tsconfig and turbo.json files allow comments.
    files: ['**/tsconfig.json', '**/tsconfig.*.json', 'turbo.json'],
    language: 'json/jsonc',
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
      // GitHub looks for its community files by these uppercase names.
      'unicorn/filename-case': [
        'error',
        {
          case: 'kebabCase',
          ignore: [
            /^(?:CHANGELOG|CODE_OF_CONDUCT|CONTRIBUTING|PULL_REQUEST_TEMPLATE|README|SECURITY)\.md$/u,
          ],
        },
      ],
    },
  },
  {
    // Formatting belongs to Prettier, so turn off every rule it covers.
    extends: [prettier],
    files: ['**/*.ts'],
  },
);
