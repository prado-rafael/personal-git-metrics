import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { writeFileAtomically } from '../src/file.mjs';
import { createSnapshot, readSnapshot, SNAPSHOT_VERSION, writeSnapshot } from '../src/snapshot.mjs';

const config = {
  github: { username: 'sample-user', organization: 'sample-org' },
  gitlab: { enabled: false, username: null, baseUrl: 'https://gitlab.example' },
  period: { since: '2025-01-01' },
  timeZone: 'UTC',
  businessHours: [9, 17],
  jiraKeyPattern: null,
  botReviewers: ['sample-bot'],
  aiCoauthorPattern: 'example-assistant',
  sizeBuckets: [['S', 100], ['L', null]],
  milestones: [],
  presentation: { rollingWeeks: 4, topRepositories: 5, topPeople: 8 },
};

const results = {
  github: {
    prs: [{
      platform: 'github',
      author: 'sample-user',
      title: 'feat: fictional dashboard fixture',
      url: 'https://github.com/sample-org/sample-repo/pull/42',
      repo: 'sample-org/sample-repo',
      createdAt: '2025-02-01T10:00:00.000Z',
      mergedAt: '2025-02-02T10:00:00.000Z',
      additions: 12,
      deletions: 3,
      changedFiles: 2,
      firstCommitDate: null,
      firstReviewDate: null,
      firstApprovalDate: null,
      totalCommits: 1,
      reviewRounds: 0,
      totalReviews: 0,
      hadChangesRequested: false,
      hadExternalReview: false,
      selfMerged: true,
      reviewers: [],
      mergedBy: 'sample-user',
      coAuthorCommitCounts: {},
      hasAgentSignature: false,
      aiCommits: 0,
      commitsScanned: 1,
      detailVersion: 2,
    }],
    reviewed_prs: [],
    reviewed_prs_scope: 'all_states',
  },
  gitlab: { prs: [] },
};

async function temporaryDirectory(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'personal-metrics-snapshot-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('snapshot round trip preserves normalized results and collection metadata without credentials', async t => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, 'snapshot.json');
  const timestamp = new Date('2025-02-03T04:05:06.000Z');
  const snapshot = await writeSnapshot(destination, config, results, timestamp);
  const read = await readSnapshot(destination, config);
  const serialized = await readFile(destination, 'utf8');

  assert.equal(snapshot.version, SNAPSHOT_VERSION);
  assert.equal(read.collectedAt, timestamp.toISOString());
  assert.deepEqual(read.results, results);
  assert.deepEqual(read.collectionSettings.github, config.github);
  assert.deepEqual(read.collectionSettings.gitlab, { enabled: false });
  assert.equal(serialized.includes('GITHUB_TOKEN'), false);
  assert.equal(serialized.includes('GITLAB_TOKEN'), false);
  assert.equal(serialized.includes('api.github.com'), false);
  assert.equal((await stat(destination)).mode & 0o077, 0);
});

test('render-only settings may change while collection settings must match', async t => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, 'snapshot.json');
  await writeSnapshot(destination, config, results, new Date('2025-02-03T04:05:06.000Z'));

  const renderChanges = structuredClone(config);
  renderChanges.timeZone = 'Europe/Lisbon';
  renderChanges.businessHours = [8, 16];
  renderChanges.jiraKeyPattern = 'SAMPLE-[0-9]+';
  renderChanges.sizeBuckets = [['XS', 20], ['XL', null]];
  renderChanges.presentation.topPeople = 12;
  assert.deepEqual((await readSnapshot(destination, renderChanges)).results, results);

  const collectionChanges = [
    ['GitHub username', value => { value.github.username = 'different-user'; }],
    ['GitHub organization', value => { value.github.organization = 'different-org'; }],
    ['period', value => { value.period.since = '2025-02-01'; }],
    ['bot reviewers', value => { value.botReviewers = ['different-bot']; }],
    ['AI coauthor pattern', value => { value.aiCoauthorPattern = 'different-pattern'; }],
  ];
  for (const [label, change] of collectionChanges) {
    const changed = structuredClone(config);
    change(changed);
    await assert.rejects(readSnapshot(destination, changed), /Collection settings have changed.*make run/,
      `expected changed ${label} to require a fresh collection`);
  }

  const withGitLab = structuredClone(config);
  withGitLab.gitlab = { enabled: true, username: 'sample-gl-user', baseUrl: 'https://gitlab.example/team' };
  const gitLabDestination = path.join(directory, 'gitlab-snapshot.json');
  await writeSnapshot(gitLabDestination, withGitLab, results, new Date('2025-02-03T04:05:06.000Z'));
  for (const changedSetting of [
    { ...withGitLab, gitlab: { ...withGitLab.gitlab, username: 'another-gl-user' } },
    { ...withGitLab, gitlab: { ...withGitLab.gitlab, baseUrl: 'https://other.example/team' } },
    { ...withGitLab, gitlab: { ...withGitLab.gitlab, enabled: false } },
  ]) {
    await assert.rejects(readSnapshot(gitLabDestination, changedSetting), /Collection settings have changed.*make run/);
  }
});

test('missing, malformed, incompatible, and corrupt snapshots fail with safe guidance', async t => {
  const directory = await temporaryDirectory(t);
  const missing = path.join(directory, 'missing.json');
  await assert.rejects(readSnapshot(missing, config), /snapshot is missing.*make run/);

  const destination = path.join(directory, 'snapshot.json');
  await writeFile(destination, '{not json');
  await assert.rejects(readSnapshot(destination, config), error => {
    assert.match(error.message, /not valid JSON.*make run/);
    assert.equal(error.message.includes('not json'), false);
    return true;
  });

  const incompatible = createSnapshot(config, results, new Date('2025-02-03T04:05:06.000Z'));
  incompatible.version += 1;
  await writeFile(destination, JSON.stringify(incompatible));
  await assert.rejects(readSnapshot(destination, config), /invalid format.*make run/);

  const corrupt = createSnapshot(config, results, new Date('2025-02-03T04:05:06.000Z'));
  corrupt.results.github.prs = null;
  await writeFile(destination, JSON.stringify(corrupt));
  await assert.rejects(readSnapshot(destination, config), /invalid format.*make run/);
});

test('atomic file replacement leaves private files and does not remove an existing destination on failure', async t => {
  const directory = await temporaryDirectory(t);
  const nested = path.join(directory, 'private', 'output.txt');
  await writeFileAtomically(nested, 'first');
  await writeFileAtomically(nested, 'replacement');
  assert.equal(await readFile(nested, 'utf8'), 'replacement');
  assert.equal((await stat(path.dirname(nested))).mode & 0o077, 0);
  assert.equal((await stat(nested)).mode & 0o077, 0);

  const blockedDestination = path.join(directory, 'directory-destination');
  await mkdir(blockedDestination);
  await writeFile(path.join(blockedDestination, 'preserve.txt'), 'still here');
  await assert.rejects(writeFileAtomically(blockedDestination, 'replacement'));
  assert.equal(await readFile(path.join(blockedDestination, 'preserve.txt'), 'utf8'), 'still here');
  assert.deepEqual((await readdir(directory)).filter(name => name.endsWith('.tmp')), []);
});
