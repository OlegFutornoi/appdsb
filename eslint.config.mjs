import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { configs as wdioConfigs } from 'eslint-plugin-wdio';
import playwright from 'eslint-plugin-playwright';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
    {
        ignores: [
            'node_modules/**',
            'logs/**',
            'allure-results/**',
            'allure-report/**',
            'test-results/**',
            'playwright-report/**',
            'dumps/**',
            'dist/**',
            '.husky/**',
            '.agents/**',
            '.agent/**',
            '*.mjs',
            'scripts/*.mjs',
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        ...wdioConfigs['flat/recommended'],
        files: ['tests/mobile/**/*.ts', 'tests/e2e/**/*.ts', 'config/wdio.*.ts', 'shared/helpers/**/*.ts'],
    },
    {
        ...playwright.configs['flat/recommended'],
        files: ['tests/api/**/*.ts', 'tests/web/**/*.ts', 'shared/web/**/*.ts'],
        rules: {
            ...playwright.configs['flat/recommended'].rules,
            'playwright/no-wait-for-timeout': 'error',
            'playwright/no-page-pause': 'error',
        },
    },
    {
        files: ['**/*.ts'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'error',
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
            'no-console': ['warn', { allow: ['warn', 'error'] }],
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['../../*'],
                            message:
                                'Use path aliases (@config/*, @shared/*, @ds/*, @dsb/*, @tests/*) instead of deep relative imports.',
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ['tests/mobile/**/*.ts', 'tests/e2e/**/*.ts', 'config/wdio.*.ts', 'shared/helpers/**/*.ts'],
        rules: {
            'wdio/no-pause': 'error',
            'wdio/no-debug': 'error',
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
