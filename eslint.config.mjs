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
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['**/*.mjs'],
        languageOptions: {
            globals: {
                process: 'readonly',
                console: 'readonly',
                Buffer: 'readonly',
                URL: 'readonly',
                fetch: 'readonly',
                AbortSignal: 'readonly',
                setTimeout: 'readonly',
                clearTimeout: 'readonly',
            },
        },
        rules: {
            'no-console': 'off',
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        },
    },
    {
        ...wdioConfigs['flat/recommended'],
        files: [
            'tests/mobile/**/*.ts',
            'tests/e2e/**/*.ts',
            'config/wdio.*.ts',
            'shared/helpers/**/*.ts',
            'scripts/**/*.ts',
        ],
    },
    {
        ...playwright.configs['flat/recommended'],
        files: ['tests/api/**/*.ts', 'tests/web/**/*.ts', 'shared/web/**/*.ts'],
        rules: {
            ...playwright.configs['flat/recommended'].rules,
            'playwright/missing-playwright-await': 'error',
            'playwright/no-wait-for-timeout': 'error',
            'playwright/no-force-option': 'error',
            'playwright/no-networkidle': 'error',
            'playwright/no-focused-test': 'error',
            'playwright/no-skipped-test': 'error',
            'playwright/prefer-web-first-assertions': 'error',
            'playwright/expect-expect': 'error',
            'playwright/no-conditional-expect': 'error',
            'playwright/no-conditional-in-test': 'error',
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
        files: ['tests/mobile/ds/**/*.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['../../*'],
                            message:
                                'Use path aliases (@config/*, @shared/*, @ds/*, @dsb/*, @tests/*) instead of deep relative imports.',
                        },
                        {
                            group: ['@dsb/*', '**/tests/mobile/dsb/**'],
                            message: 'Never import DSB modules into DS tests (mobile-aqa.md §1).',
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ['tests/mobile/dsb/**/*.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['../../*'],
                            message:
                                'Use path aliases (@config/*, @shared/*, @ds/*, @dsb/*, @tests/*) instead of deep relative imports.',
                        },
                        {
                            group: ['@ds/*', '**/tests/mobile/ds/**'],
                            message: 'Never import DS modules into DSB tests (mobile-aqa.md §1).',
                        },
                    ],
                },
            ],
        },
    },
    {
        files: [
            'tests/mobile/**/*.ts',
            'tests/e2e/**/*.ts',
            'config/wdio.*.ts',
            'shared/helpers/**/*.ts',
            'scripts/**/*.ts',
        ],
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
