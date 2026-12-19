import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import stylistic from '@stylistic/eslint-plugin';
import globals from 'globals';

export default tseslint.config(
  {ignores: ['dist/', 'coverage/']},
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {...globals.browser, ...globals.node},
    },
    plugins: {'@stylistic': stylistic},
    rules: {
      'no-constant-condition': 'off',
      'one-var': ['error', 'never'],
      'dot-notation': 'error',
      'no-with': 'error',
      '@stylistic/indent': ['error', 2, {SwitchCase: 1}],
      '@stylistic/linebreak-style': ['error', 'unix'],
      '@stylistic/quotes': ['error', 'single', {avoidEscape: true}],
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/keyword-spacing': 'error',
      '@stylistic/space-before-function-paren': ['error', {anonymous: 'never', named: 'never', asyncArrow: 'always', catch: 'always'}],
      '@stylistic/array-bracket-spacing': ['error', 'never'],
      '@stylistic/space-in-parens': ['error', 'never'],
      '@stylistic/key-spacing': 'error',
      '@stylistic/no-trailing-spaces': 'error',
      '@stylistic/function-call-spacing': 'error',
      '@stylistic/spaced-comment': ['error', 'always'],
      '@stylistic/space-infix-ops': 'error',
      '@stylistic/comma-style': ['error', 'last'],
      '@stylistic/space-before-blocks': ['error', 'always'],
      '@stylistic/brace-style': ['error', 'stroustrup'],
      '@stylistic/eol-last': 'error',
    },
  },
  {
    files: ['**/__tests__/**'],
    rules: {'no-var': 'off', '@typescript-eslint/no-unused-expressions': 'off'},
  },
);
