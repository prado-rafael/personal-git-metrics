import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveCollectionEnv } from './auth.mjs';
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

async function render(snapshots, config, profile, onProgress) {
  const dashboard = buildDashboard(snapshots, config);
  const path = `.local/site/${profile}/dashboard.json`;
  onProgress?.('[sync] Writing dashboard JSON...');
  await writeJson(new URL(`../${path}`, import.meta.url), dashboard);
  (onProgress || console.log)(`Wrote ${dashboard.charts.length} panels to ${path}`);
}

async function main([command, ...args]) {
  if (args.length || !['sync', 'demo'].includes(command)) {
    throw new Error('Usage: make run | npm run dev:demo');
  }
  if (command === 'demo') {
    const config = await loadConfig(new URL('../dashboard.config.example.json', import.meta.url));
    const { demoSnapshots } = await import('../fixtures/demo.mjs');
    return render(demoSnapshots, config, 'demo');
  }

  const started = performance.now();
  let idleTimer;
  let active = true;
  const onProgress = (message) => {
    if (!active) return;
    console.log(message);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const seconds = Math.floor((performance.now() - started) / 1_000);
      onProgress(`[sync] Still working (${seconds}s elapsed)...`);
    }, 5_000).unref();
  };

  try {
    onProgress('[sync] Loading configuration...');
    const config = await loadConfig();
    onProgress(`[sync] Resolving ${config.gitlab?.enabled ? 'GitHub and GitLab' : 'GitHub'} credentials...`);
    const env = await resolveCollectionEnv(config);
    const { collectSnapshots } = await import('./collect.mjs');
    const snapshots = await collectSnapshots(config, { env, onProgress });
    const { github, gitlab } = snapshots;
    const gitlabSummary = config.gitlab?.enabled ? `, ${gitlab.prs.length} merged GitLab MRs` : '';
    onProgress(`[sync] Calculating dashboard metrics (${github.prs.length} merged GitHub PRs, ${github.reviewed_prs.length} reviewed GitHub PRs${gitlabSummary})...`);
    await render(snapshots, config, 'personal', onProgress);
  } finally {
    active = false;
    clearTimeout(idleTimer);
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
