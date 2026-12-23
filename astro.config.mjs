import node from '@astrojs/node';
import { defineConfig } from 'astro/config';
import { cp, mkdir } from 'node:fs/promises';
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
        const entries = ['assets', 'app.js', 'pizza-3d.js', 'iso-oven.js', 'styles.css', 'base.css', 'tokens.css', 'robots.txt', 'llms.txt'];
        await Promise.all(entries.map((name) =>
          cp(new URL('./' + name, import.meta.url), new URL(name, publicDir), { recursive: true })
        ));
      },
    },
  }],
});
