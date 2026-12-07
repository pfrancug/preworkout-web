import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const baseRules = {
  '@typescript-eslint/consistent-type-imports': 'warn',
  curly: ['warn', 'all'],
  'func-style': ['warn', 'expression'],
  'padding-line-between-statements': [
    'warn',
    { blankLine: 'always', prev: '*', next: 'return' },
  ],
  'simple-import-sort/exports': 'warn',
  'simple-import-sort/imports': [
    'warn',
    {
      groups: [
        // Type imports first
        ['^.*\\u0000$'],
        // External packages
        ['^@?\\w'],
        // Internal/absolute imports
        ['^'],
        // Relative imports
        ['^\\.'],
        // Side-effect imports (css, etc.) last
        ['^\\u0000'],
      ],
    },
  ],
};

export default defineConfig([
  {
    ignores: ['.vercel/output/**', 'dist/**'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.browser,
      parserOptions: {
        project: './tsconfig.app.json',
        tsconfigRootDir: __dirname,
      },
    },
    plugins: { react, 'simple-import-sort': simpleImportSort },
    rules: {
      ...baseRules,
      'react-hooks/incompatible-library': 'off',
      'react/jsx-curly-brace-presence': [
        'warn',
        { props: 'always', propElementValues: 'always', children: 'always' },
      ],
      'react/jsx-sort-props': [
        'warn',
        {
          callbacksLast: false,
          ignoreCase: true,
          multiline: 'last',
          noSortAlphabetically: false,
          reservedFirst: false,
          shorthandFirst: true,
        },
      ],
      'react/self-closing-comp': 'warn',
    },
  },
  {
    files: ['server/**/*.ts', 'shared/**/*.ts', 'scripts/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.node,
      parserOptions: {
        project: './tsconfig.server.json',
        tsconfigRootDir: __dirname,
      },
    },
    plugins: { 'simple-import-sort': simpleImportSort },
    rules: baseRules,
  },
]);
