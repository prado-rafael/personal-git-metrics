import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = new URL('../', import.meta.url);
const snapshotPath = '.local/snapshot.json';
const dashboardPath = '.local/site/personal/dashboard.html';

function payload(html) {
  return JSON.parse(html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
}

test('the CLI saves a snapshot, preserves it on API failure, and re-renders it offline', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'personal-metrics-cli-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await Promise.all(['src', 'web', 'fixtures', 'index.html', 'dashboard.config.example.json'].map(name => (
    cp(new URL(name, root), join(cwd, name), { recursive: true })
  )));
  await symlink(fileURLToPath(new URL('node_modules', root)), join(cwd, 'node_modules'), 'junction');
  const config = JSON.parse(await readFile(join(cwd, 'dashboard.config.example.json'), 'utf8'));
  const configPath = join(cwd, 'dashboard.config.json');
  await writeFile(configPath, JSON.stringify(config));
  await writeFile(join(cwd, 'mock-api.mjs'), `
    globalThis.fetch = async (url, { body, headers }) => {
      if (url !== 'https://api.github.com/graphql' || headers.Authorization !== 'Bearer fake-token') {
        throw new Error('Unexpected API request');
      }
      if (process.env.FAIL_COLLECTION) return Response.json({}, { status: 401 });
      const { query, variables } = JSON.parse(body);
      if (variables.searchQuery) {
        const nodes = variables.searchQuery.includes('is:merged') ? [{
          url: 'https://github.com/example-org/demo/pull/1', repository: { nameWithOwner: 'example-org/demo' },
          title: 'example: fictional PR title', author: { login: 'example-user' }, additions: 30, deletions: 5,
          createdAt: '2025-02-02T16:00:00Z', mergedAt: '2025-02-03T12:00:00Z',
        }] : [];
        return Response.json({ data: { search: { issueCount: nodes.length, nodes, pageInfo: { hasNextPage: false } } } });
      }
      if (!query.includes('commits(first: 100)')) throw new Error('Unexpected GraphQL query');
      return Response.json({ data: { repository: { pullRequest: {
        mergedBy: { login: 'example-user' }, commits: { nodes: [] }, reviews: { nodes: [] },
      } } } });
    };
  `);
  const env = { ...process.env };
  for (const key of ['GITHUB_TOKEN', 'GH_TOKEN', 'GITLAB_TOKEN', 'FAIL_COLLECTION']) delete env[key];
  const cli = (command, extraEnv = {}) => exec(process.execPath,
    ['--import', './mock-api.mjs', 'src/cli.mjs', command], { cwd, env: { ...env, ...extraEnv }, timeout: 15_000 });
  const read = path => readFile(join(cwd, path), 'utf8');

  await assert.rejects(cli('render'), /snapshot is missing.*make run/);
  await cli('run', { GITHUB_TOKEN: 'fake-token' });
  const originalSnapshot = await read(snapshotPath);
  const originalHtml = await read(dashboardPath);
  assert.doesNotMatch(originalSnapshot, /fake-token/);
  assert.match(originalSnapshot, /fictional PR title/);
  assert.doesNotMatch(originalHtml, /fake-token|fictional PR title/);
  assert.equal(payload(originalHtml).charts.length, 29);
  assert.equal(payload(originalHtml).context.timeZone, 'UTC');

  await assert.rejects(cli('run', { GITHUB_TOKEN: 'fake-token', FAIL_COLLECTION: '1' }), /401/);
  assert.equal(await read(snapshotPath), originalSnapshot);
  assert.equal(await read(dashboardPath), originalHtml);

  for (const name of ['src/auth.mjs', 'src/collect.mjs', 'mock-api.mjs']) {
    await writeFile(join(cwd, name), name === 'mock-api.mjs'
      ? "globalThis.fetch = () => { throw new Error('Network not available'); };"
      : "throw new Error('Collection code is not available offline');");
  }
  config.timeZone = 'Europe/Lisbon';
  await writeFile(configPath, JSON.stringify(config));
  await cli('render');
  const renderedHtml = await read(dashboardPath);
  assert.equal(payload(renderedHtml).context.timeZone, 'Europe/Lisbon');
  assert.equal(await read(snapshotPath), originalSnapshot);

  config.github.organization = 'different-org';
  await writeFile(configPath, JSON.stringify(config));
  await assert.rejects(cli('render'), /Collection settings have changed.*make run/);
  assert.equal(await read(dashboardPath), renderedHtml);

  await writeFile(configPath, '{malformed personal configuration');
  await cli('demo');
  assert.equal(payload(await read('.local/build/demo/index.html')).charts.length, 29);
  assert.equal(await read(snapshotPath), originalSnapshot);
});
