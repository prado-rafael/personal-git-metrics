import { readSnapshot, writeSnapshot } from './snapshot.mjs';
import { writeFileAtomically } from './file.mjs';

const SNAPSHOT_PATH = new URL('../.local/snapshot.json', import.meta.url);
const PERSONAL_HTML_PATH = new URL('../.local/site/personal/dashboard.html', import.meta.url);
const DEMO_HTML_PATH = new URL('../.local/build/demo/index.html', import.meta.url);

async function renderHtml(results, config, destination, outputPath, onProgress, progressLabel) {
  const { buildDashboard } = await import('./metrics.mjs');
  const dashboard = buildDashboard(results, config);
  const html = await (await import('./render-html.mjs')).buildDashboardHtml(dashboard);
  onProgress?.(`${progressLabel} Writing dashboard HTML...`);
  await writeFileAtomically(destination, html);
  (onProgress || console.log)(`Wrote ${dashboard.charts.length} panels to ${outputPath}`);
}

async function run(onProgress) {
  const { loadConfig } = await import('./config.mjs');
  const { resolveCollectionEnv } = await import('./auth.mjs');
  onProgress('[sync] Loading configuration...');
  const config = await loadConfig();
  onProgress(`[sync] Resolving ${config.gitlab?.enabled ? 'GitHub and GitLab' : 'GitHub'} credentials...`);
  const env = await resolveCollectionEnv(config);
  const { collectSnapshots } = await import('./collect.mjs');
  const results = await collectSnapshots(config, { env, onProgress });

  onProgress('[sync] Saving collection snapshot...');
  await writeSnapshot(SNAPSHOT_PATH, config, results);
  const { github, gitlab } = results;
  const gitlabSummary = config.gitlab?.enabled ? `, ${gitlab.prs.length} merged GitLab MRs` : '';
  onProgress(`[sync] Calculating dashboard metrics (${github.prs.length} merged GitHub PRs, ${github.reviewed_prs.length} reviewed GitHub PRs${gitlabSummary})...`);
  await renderHtml(results, config, PERSONAL_HTML_PATH, '.local/site/personal/dashboard.html', onProgress, '[sync]');
}

async function render() {
  const { loadConfig } = await import('./config.mjs');
  console.log('[render] Loading configuration...');
  const config = await loadConfig();
  const snapshot = await readSnapshot(SNAPSHOT_PATH, config);
  const { github, gitlab } = snapshot.results;
  const gitlabSummary = config.gitlab?.enabled ? `, ${gitlab.prs.length} merged GitLab MRs` : '';
  console.log(`[render] Calculating dashboard metrics (${github.prs.length} merged GitHub PRs, ${github.reviewed_prs.length} reviewed GitHub PRs${gitlabSummary})...`);
  await renderHtml(snapshot.results, config, PERSONAL_HTML_PATH, '.local/site/personal/dashboard.html', console.log, '[render]');
}

async function demo() {
  const { loadConfig } = await import('./config.mjs');
  const config = await loadConfig(new URL('../dashboard.config.example.json', import.meta.url));
  const { demoSnapshots } = await import('../fixtures/demo.mjs');
  console.log('[demo] Calculating dashboard metrics...');
  await renderHtml(demoSnapshots, config, DEMO_HTML_PATH, '.local/build/demo/index.html', console.log, '[demo]');
}

async function main([command, ...args]) {
  if (args.length || !['run', 'render', 'demo'].includes(command)) {
    throw new Error('Usage: node src/cli.mjs run | render | demo');
  }
  if (command === 'demo') return demo();
  if (command === 'render') return render();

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
    await run(onProgress);
  } finally {
    active = false;
    clearTimeout(idleTimer);
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
