// Flat ESLint config. Enforces the typing and async-safety rules in AGENTS.md
// at build time so violations fail `npm run lint` instead of reaching review.
import eslint from '@eslint/js';
import pluginSecurity from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  // Lab 10 — OWASP-oriented static analysis (injection sinks, unsafe regexes, timing leaks).
  pluginSecurity.configs.recommended,
  {
    files: ['src/**/*.ts', 'shared/**/*.ts', 'e2e/**/*.ts', 'playwright.config.ts'],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './e2e/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // AGENTS.md §4 — `any` is forbidden, in every form.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',

      // AGENTS.md §4 — explicit signatures at module boundaries.
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: false, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],

      // AGENTS.md §4 — no unhandled promises.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],

      // AGENTS.md §4 — narrow `unknown` instead of suppressing the checker.
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',

      // AGENTS.md §2 — ES modules only.
      '@typescript-eslint/no-require-imports': 'error',

      // General hygiene.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      eqeqeq: ['error', 'always'],
      'no-console': 'off', // Allowed in server.ts bootstrap logging only.
    },
  },
  {
    // Mongoose types each schema path as the `SchemaTypeOptions` class but documents plain
    // object literals as the way to write them; typescript-eslint 8.74 (the Lab 10 security
    // upgrade) started flagging that idiom. Scoped to schema files only.
    files: ['src/models/**/*.model.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },
);
