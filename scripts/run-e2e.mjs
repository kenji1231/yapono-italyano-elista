import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const qa = { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' };

function run(args, extra) {
  const result = spawnSync(process.execPath, args, { cwd, env: { ...qa, ...extra }, stdio: 'inherit' });
  if (result.error) {
    console.error(result.error.message);
    return 1;
  }
  return result.status ?? 1;
}

const build = run(['node_modules/astro/astro.js', 'build', '--config', 'tests/fixtures/pr6-astro.config.mjs'], {
  PLAYWRIGHT_PR6_BUILD: '1',
});
process.exitCode = build || run(['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
  PLAYWRIGHT_PR6_RELEASE: '1',
});
