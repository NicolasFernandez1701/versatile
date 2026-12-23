import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite
    ],
    languageOptions: {
      globals: globals.browser
    }
  },
  // F3 factory gate: platform non-UI modules stay framework-agnostic and
  // independent of the app core (src/core, src/ui, src/pages).
  {
    files: [
      'src/platform/db/**/*.{ts,tsx}',
      'src/platform/auth/**/*.{ts,tsx}',
      'src/platform/users/**/*.{ts,tsx}',
      'src/platform/notifications/**/*.{ts,tsx}',
      'src/platform/contracts/**/*.{ts,tsx}',
      'src/platform/utils/**/*.{ts,tsx}',
      'src/platform/theme/**/*.{ts,tsx}'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react-router', 'react-router-dom', 'react-router*', 'react-router-dom/*'],
              message: 'platform non-UI modules must stay framework-agnostic (F3 gate).'
            },
            {
              group: ['**/core/**', '@/core/**', '@/core/*', '@/ui/**', '../../core/**', '../../../core/**'],
              message: 'platform must not depend on the app core or app UI (F3 gate).'
            }
          ]
        }
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'window',
          message: 'platform non-UI modules must not touch the DOM/BOM (F3 gate).'
        },
        {
          name: 'document',
          message: 'platform non-UI modules must not touch the DOM/BOM (F3 gate).'
        },
        {
          name: 'localStorage',
          message: 'platform non-UI modules must not touch storage APIs (F3 gate).'
        },
        {
          name: 'navigator',
          message: 'platform non-UI modules must not touch navigator (F3 gate).'
        }
      ]
    }
  }
]);
