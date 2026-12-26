import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      'dist/**',
      'release/**',
      'data/**',
      'node_modules/**',
      'public/**',
      'server/dicts/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        ...globals.browser,
        ...globals.es2024,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      'no-use-before-define': ['warn', { functions: false, classes: true, variables: true }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^(React|_)' }],
      'no-empty': ['off', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'no-useless-escape': 'off',
      'preserve-caught-error': 'off',
      'no-control-regex': 'off',
      'no-undef': 'error',
    },
  },
  {
    files: ['server/**/*.js', 'electron/**/*.mjs', 'scripts/**/*.mjs', 'vite.config.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.es2024,
        WebSocket: 'readonly',
      },
    },
    rules: {
      'no-use-before-define': ['warn', { functions: false, classes: true, variables: true }],
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-empty': ['off', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'no-useless-escape': 'off',
      'preserve-caught-error': 'off',
      'no-control-regex': 'off',
      'no-undef': 'error',
    },
  },
];
