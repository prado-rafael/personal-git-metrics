import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { demoSnapshots } from '../fixtures/demo.mjs';
import { buildDashboard } from '../src/metrics.mjs';
import { buildDashboardHtml } from '../src/render-html.mjs';
import { CHARTS } from '../web/contract.mjs';

const config = {
  github: { username: 'example-user', organization: null },
  gitlab: { enabled: false, username: null, baseUrl: 'https://gitlab.example.test' },
  period: { since: '2025-11-01' },
  timeZone: 'UTC',
  businessHours: [9, 17],
  jiraKeyPattern: '\\bDEMO-\\d+\\b',
  botReviewers: [],
  aiCoauthorPattern: 'claude|copilot',
  sizeBuckets: [['XS', 50], ['S', 200], ['M', 500], ['L', 1000], ['XL', null]],
  milestones: [],
  presentation: { rollingWeeks: 4, topRepositories: 4, topPeople: 10 },
};

test('buildDashboardHtml creates a self-contained offline page and safely embeds computed metrics', async () => {
  const payload = buildDashboard(demoSnapshots, config);
  const hostileAuthor = '</script><img src=x onerror=alert(1)> & <script>alert("demo")</script> __DASHBOARD_SCRIPT__';
  payload.context.author = hostileAuthor;

  const html = await buildDashboardHtml(payload);
  const data = html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(data, 'computed payload is embedded in an application/json script');
  const parsedPayload = JSON.parse(data[1]);
  assert.deepEqual(parsedPayload, payload);
  assert.equal(parsedPayload.charts.length, 29);
  assert.equal(parsedPayload.context.author, hostileAuthor);
  assert.equal(Object.hasOwn(parsedPayload, 'github'), false);
  assert.ok(data[1].includes('\\u003c/script\\u003e'));
  assert.ok(!html.includes(hostileAuthor));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));

  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  const applicationScript = scripts.at(-1)?.[1];
  assert.ok(applicationScript);
  assert.doesNotThrow(() => new Script(applicationScript), 'bundled JavaScript is valid after inlining');
  assert.doesNotMatch(applicationScript, /<\/script/i, 'bundle cannot close its inline script element');
  assert.doesNotMatch(applicationScript, /\bfetch\s*\(/i, 'dashboard data is not fetched at runtime');

  const stylesheet = html.match(/<style id="dashboard-styles">([\s\S]*?)<\/style>/)?.[1];
  assert.ok(stylesheet);
  assert.doesNotMatch(stylesheet.trimStart(), /^\/\*/, 'the inlined CSS is not wrapped in a template comment');
  assert.doesNotMatch(stylesheet, /<\/style/i, 'inlined CSS cannot close its style element');
  assert.doesNotMatch(stylesheet, /@import\s+url\s*\(\s*["']?https?:/i);
  assert.doesNotMatch(html, /<(?:script|link|iframe|img)\b[^>]*(?:src|href)\s*=\s*["']https?:/i);
  for (const chart of CHARTS) assert.ok(html.includes(chart.id), `bundled dashboard includes ${chart.id}`);
});

test('buildDashboardHtml rejects an invalid dashboard contract', async () => {
  await assert.rejects(() => buildDashboardHtml({ version: 1 }), /Dashboard context is missing/);
});
