import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import production from '../../astro.config.mjs';

if (process.env.PLAYWRIGHT_PR6_BUILD !== '1') throw new Error('Use npm run test:e2e for the isolated release fixture');

export default defineConfig({
  ...production,
  root: fileURLToPath(new URL('../../', import.meta.url)),
  outDir: fileURLToPath(new URL('../../.pr1-generated/pr6-ssr/', import.meta.url)),
  vite: {
    ...production.vite,
    resolve: {
      alias: [{
        find: '../../lib/order-hooks',
        replacement: fileURLToPath(new URL('./pr6-order-hook.ts', import.meta.url)),
      }],
    },
  },
});
