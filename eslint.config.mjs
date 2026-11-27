import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { configs as wdioConfigs } from 'eslint-plugin-wdio';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
    {
        ignores: [
            'node_modules/**',
            'logs/**',
            'allure-results/**',
            'allure-report/**',
            'dumps/**',
            'dist/**',
            '.husky/**',
            '*.mjs',
            'scripts/*.mjs',
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        ...wdioConfigs['flat/recommended'],
        files: ['**/*.ts'],
    },
    {
        files: ['**/*.ts'],
        rules: {
            'wdio/no-pause': 'error',
            'wdio/no-debug': 'error',
            '@typescript-eslint/no-explicit-any': 'error',
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
            'no-console': ['warn', { allow: ['warn', 'error'] }],
        },
    },
    {
        files: ['scripts/**/*.ts'],
        rules: {
            'no-console': 'off',
        },
    },
    prettierConfig
);
