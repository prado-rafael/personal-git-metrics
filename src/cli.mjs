import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from './config.mjs';
import { buildDashboard } from './metrics.mjs';

async function writeJson(url, value) {
  const path = fileURLToPath(url);
  const temp = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

async function render(snapshots, config, profile) {
  const dashboard = buildDashboard(snapshots, config);
  const path = `.local/site/${profile}/dashboard.json`;
  await writeJson(new URL(`../${path}`, import.meta.url), dashboard);
  console.log(`Wrote ${dashboard.charts.length} panels to ${path}`);
}

async function main([command, ...args]) {
  if (args.length || !['sync', 'demo'].includes(command)) {
    throw new Error('Usage: make run | make run-preview | npm run dev:demo');
  }
  if (command === 'demo') {
    const config = await loadConfig(new URL('../dashboard.config.example.json', import.meta.url));
    const { demoSnapshots } = await import('../fixtures/demo.mjs');
    return render(demoSnapshots, config, 'demo');
  }

  const config = await loadConfig();
  const { collectSnapshots } = await import('./collect.mjs');
  return render(await collectSnapshots(config), config, 'personal');
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
