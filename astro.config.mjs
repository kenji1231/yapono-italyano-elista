import node from '@astrojs/node';
import { defineConfig } from 'astro/config';
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const publicDir = new URL('./.pr1-generated/public/', import.meta.url);

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  publicDir: fileURLToPath(publicDir),
  integrations: [{
    name: 'legacy-storefront-assets',
    hooks: {
      'astro:config:setup': async () => {
        await mkdir(publicDir, { recursive: true });
        // Keep the GitHub Pages prototype intact while Astro serves the same assets.
        const entries = ['assets', 'app.js', 'storefront-rules.mjs', 'admin.js', 'admin.css', 'pizza-3d.js', 'iso-oven.js', 'styles.css', 'base.css', 'tokens.css', 'legal.css'];
        await Promise.all(entries.map((name) =>
          cp(new URL('./' + name, import.meta.url), new URL(name, publicDir), { recursive: true })
        ));
        // These files use the approved SITE_URL at runtime, never stale static copies.
        await rm(new URL('robots.txt', publicDir), { force: true });
        await rm(new URL('llms.txt', publicDir), { force: true });
        await mkdir(new URL('models/draco/', publicDir), { recursive: true });
        for (const name of ['pizza-sorrento.glb', 'draco/draco_decoder.wasm', 'draco/draco_wasm_wrapper.js', 'draco/LICENSE.txt']) {
          const staged = new URL('models/' + name, publicDir);
          try { await cp(new URL('./public/models/' + name, import.meta.url), staged); }
          catch (error) {
            if (error.code !== 'ENOENT') throw error;
            await rm(staged, { force: true });
          }
        }
      },
    },
  }],
});
