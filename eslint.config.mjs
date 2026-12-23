import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', '.astro/**', '.pr1-generated/**', 'test-results/**', 'playwright-report/**'] },
  ...tseslint.configs.recommended,
);
