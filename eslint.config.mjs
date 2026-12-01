import eslint from '@eslint/js';

export default [
  { ignores: ['node_modules/**', 'dist/**', '.next/**'] },
  {
    files: ['scripts/**/*.mjs'],
    ...eslint.configs.recommended,
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
      },
    },
  },
];
