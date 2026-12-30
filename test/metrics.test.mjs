import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboard } from '../src/metrics.mjs';
import { summarizeCoAuthors } from '../src/collect/coauthors.mjs';

const config = {
  github: { username: 'alice', organization: null },
  gitlab: { enabled: true, username: null, baseUrl: 'https://gitlab.example.test' },
  period: { since: '2025-01-01' },
  timeZone: 'America/Los_Angeles',
  businessHours: [8, 19],
  jiraKeyPattern: '\\bDEMO-\\d+\\b',
  botReviewers: ['automation[bot]'],
  aiCoauthorPattern: 'claude|anthropic|copilot|codex|openai|cursor|gemini|devin|aider',
  sizeBuckets: [['XS', 50], ['S', 200], ['M', 500], ['L', 1000], ['XL', null]],
  milestones: [{ date: '2025-02-01', label: 'Synthetic milestone', color: '#000000' }],
  presentation: { rollingWeeks: 4, topRepositories: 4, topPeople: 10 },
};

const github = {
  reviewed_prs_scope: 'all_states',
  prs: [
    {
      platform: 'github', repo: 'org/alpha', author: 'alice', title: 'feat: DEMO-11 add widget',
      createdAt: '2025-01-04T10:00:00Z', mergedAt: '2025-01-06T01:00:00Z',
      firstCommitDate: '2025-01-03T10:00:00Z', firstReviewDate: '2025-01-04T12:00:00Z',
      firstApprovalDate: '2025-01-05T12:00:00Z', additions: 80, deletions: 20,
      hadChangesRequested: true, selfMerged: false, mergedBy: 'bob', reviewers: ['bob', 'cara'],
      coAuthorCommitCounts: { 'Claude Opus 5 (context)': 2, 'Human Reviewer': 1 },
    },
    {
      platform: 'github', repo: 'org/beta', author: 'alice', title: 'revert: undo widget',
      createdAt: '2025-01-08T18:00:00Z', mergedAt: '2025-01-08T20:00:00Z',
      firstCommitDate: '2025-01-08T16:00:00Z', firstReviewDate: null,
      firstApprovalDate: null, additions: 0, deletions: 0,
      hadChangesRequested: false, selfMerged: true, mergedBy: 'alice', reviewers: ['bob'],
      coAuthorCommitCounts: {},
    },
    {
      platform: 'github', repo: 'org/alpha', author: 'alice', title: 'fix: close gap',
      createdAt: '2025-02-16T10:00:00Z', mergedAt: '2025-02-17T20:00:00Z',
      firstCommitDate: '2025-02-15T10:00:00Z', additions: 20, deletions: 5,
      hadChangesRequested: null, selfMerged: null, mergedBy: null, reviewers: ['cara'],
    },
  ],
  reviewed_prs: [
    {
      author: 'eve', repo: 'org/reviewed', createdAt: '2025-01-26T10:00:00Z',
      myReviewDate: '2025-01-27T10:00:00Z', mergedBy: 'alice',
    },
  ],
};

const gitlab = {
  prs: [
    {
      platform: 'gitlab', repo: 'group/project', author: 'alice', title: 'feat: GitLab change',
      createdAt: '2025-02-09T10:00:00Z', mergedAt: '2025-02-10T10:00:00Z',
      firstCommitDate: '2025-02-08T10:00:00Z', additions: 30, deletions: 10,
      hadChangesRequested: null, selfMerged: null, mergedBy: 'alice', reviewers: null,
    },
  ],
};

const expectedIds = [
  'merged', 'reviewed', 'active-days', 'size', 'size-mix', 'repo-mix', 'open-to-merge',
  'lead-time', 'coding-time', 'first-review', 'first-approval', 'approval-to-merge',
  'rework', 'reverts', 'self-merge', 'work-mix', 'traceability', 'ai-coauthors',
  'review-ratio', 'authors', 'merge-ownership', 'top-reviewers', 'top-authors',
  'review-response', 'wip', 'merge-heatmap', 'outside-hours', 'repos', 'line-churn',
];

function chart(result, id) {
  return result.charts.find((item) => item.id === id);
}

test('buildDashboard returns all 29 ordered panels with aligned series and audit arrays', () => {
  const result = buildDashboard({ github, gitlab }, config);
  assert.deepEqual(result.charts.map((item) => item.id), expectedIds);
  const expectedSeriesLabels = [
    ['Merged', 'Rolling average'], ['Reviewed', 'Rolling average'], ['PRs per active day', 'Active days'],
    ['Median', 'P90'], ['XS', 'S', 'M', 'L', 'XL'], ['alpha', 'project', 'beta'],
    ['Median', 'P90'], ['Median', 'P90'], ['Median', 'P90'], ['Median', 'P90'],
    ['Median', 'P90'], ['Median', 'P90'], ['Rework rate'], ['Reverts', 'Revert rate'],
    ['Self-merge rate'], ['feature', 'fix', 'refactor', 'perf', 'chore', 'other'],
    ['Traced', 'Distinct tickets'], ['Claude Opus 5', 'no AI trailer', 'AI-assisted rate'],
    ['Reviews per authored PR', 'Rolling ratio'], ['Distinct authors'],
    ['mine, merged by me', 'mine, merged by others', "others' (reviewed by me), merged by me"],
    ['PRs'], ['PRs'], ['Median', 'P90'], ['Open PRs', 'Rolling average'],
    Array.from({ length: 24 }, (_, index) => `${23 - index}:00`), ['After hours', 'Weekend'],
    ['Repositories'], ['Added', 'Deleted', 'Deleted / added'],
  ];
  assert.deepEqual(result.charts.map((item) => item.series.map((series) => series.label)), expectedSeriesLabels);
  const expectedSeriesTypes = [
    ['bar', 'line'], ['bar', 'line'], ['bar', 'line'], ['line', 'line'],
    ['bar', 'bar', 'bar', 'bar', 'bar'], ['bar', 'bar', 'bar'],
    ['line', 'line'], ['line', 'line'], ['line', 'line'], ['line', 'line'],
    ['line', 'line'], ['line', 'line'], ['bar'], ['bar', 'line'], ['bar'],
    ['bar', 'bar', 'bar', 'bar', 'bar', 'bar'], ['bar', 'line'], ['bar', 'bar', 'line'],
    ['bar', 'line'], ['bar'], ['bar', 'bar', 'bar'], ['bar'], ['bar'], ['line', 'line'],
    ['bar', 'line'], Array(24).fill('bar'), ['bar', 'bar'], ['bar'], ['bar', 'bar', 'line'],
  ];
  assert.deepEqual(result.charts.map((item) => item.series.map((series) => series.type)), expectedSeriesTypes);
  assert.deepEqual(result.charts.filter((item) => item.stacked).map((item) => item.id), [
    'size-mix', 'repo-mix', 'work-mix', 'ai-coauthors', 'merge-ownership', 'outside-hours',
  ]);
  assert.deepEqual(result.charts.flatMap((item) => item.series
    .filter((series) => series.axis)
    .map((series) => [item.id, series.label, series.axis])), [
    ['active-days', 'Active days', 'y2'], ['reverts', 'Revert rate', 'y2'],
    ['traceability', 'Distinct tickets', 'y2'], ['ai-coauthors', 'AI-assisted rate', 'y2'],
    ['line-churn', 'Deleted / added', 'y2'],
  ]);
  assert.equal(result.version, 1);
  assert.deepEqual(result.context, {
    author: 'alice', timeZone: 'America/Los_Angeles', businessHours: [8, 19],
    reviewScope: 'all_states', gitlabIncluded: true, milestones: config.milestones,
    coverage: { from: '2025-01-06', to: '2025-02-17' },
  });

  for (const item of result.charts) {
    assert.ok(['weekly', 'monthly', 'people', 'heatmap'].includes(item.kind), item.id);
    for (const series of item.series) {
      assert.equal(series.values.length, item.labels.length, `${item.id}: ${series.label}`);
      assert.ok(['bar', 'line'].includes(series.type));
      assert.ok(series.values.every((value) => value === null || Number.isFinite(value)));
    }
  }
  assert.deepEqual(chart(result, 'merged').labels, ['2025-01-06', '2025-01-13', '2025-01-20', '2025-01-27', '2025-02-03', '2025-02-10', '2025-02-17']);
  assert.deepEqual(chart(result, 'merged').series[0].values, [2, 0, 0, 0, 0, 1, 1]);
  assert.deepEqual(chart(result, 'merged').series[1].values, [null, null, null, 0.5, 0, 0.25, 0.5]);
  assert.deepEqual(chart(result, 'reviewed').series[0].values, [0, 0, 0, 1, 0, 0, 0]);
  assert.deepEqual(chart(result, 'active-days').labels, ['2025-01', '2025-02']);
  assert.deepEqual(chart(result, 'active-days').series[0].values, [1, 1]);
  assert.deepEqual(chart(result, 'active-days').series[1], { label: 'Active days', values: [2, 2], type: 'line', axis: 'y2' });
  assert.deepEqual(result.audit, {
    weekly: {
      githubAuthored: [2, 0, 0, 0, 0, 0, 1],
      reworkEligible: [2, 0, 0, 0, 0, 0, 0],
      selfMergeEligible: [2, 0, 0, 0, 0, 0, 0],
    },
    monthly: { merges: [2, 2], aiKnown: [2, 0], additions: [80, 50] },
    totals: { githubMerged: 3, gitlabMerged: 1, reviewed: 1, repositories: 3, peakDay: '2025-01-05', peakMerges: 1 },
  });
});

test('preserves metric denominators, missing-value nulls, stack ordering, and local-calendar behavior', () => {
  const result = buildDashboard({ github, gitlab }, config);
  assert.deepEqual(chart(result, 'rework').series[0].values, [50, null, null, null, null, null, null]);
  assert.deepEqual(chart(result, 'self-merge').series[0].values, [50, null, null, null, null, null, null]);
  assert.deepEqual(chart(result, 'review-ratio').series[0].values, [0, null, null, null, null, null, 0]);
  assert.deepEqual(chart(result, 'review-ratio').series[1].values, [null, null, null, 0.5, null, null, 1]);
  assert.deepEqual(chart(result, 'review-response').series[0].values, [null, null, null, 24, null, null, null]);
  assert.deepEqual(chart(result, 'wip').series[0].values, [2, 0, 0, 0, 1, 2, 1]);
  assert.deepEqual(chart(result, 'ai-coauthors').series.map((series) => series.values), [[1, 0], [1, 0], [50, null]]);
  assert.deepEqual(chart(result, 'open-to-merge').series.map((series) => series.values), [[20.5, null, null, null, null, 24, 34], [39, null, null, null, null, 24, 34]]);
  assert.deepEqual(chart(result, 'size-mix').series.map((series) => series.label), ['XS', 'S', 'M', 'L', 'XL']);
  assert.deepEqual(chart(result, 'size-mix').series.map((series) => series.values), [
    [50, 100], [50, 0], [0, 0], [0, 0], [0, 0],
  ]);
  assert.deepEqual(chart(result, 'repo-mix').series.map((series) => series.label), ['alpha', 'project', 'beta']);
  assert.deepEqual(chart(result, 'work-mix').series.map((series) => series.label), ['feature', 'fix', 'refactor', 'perf', 'chore', 'other']);
  assert.deepEqual(chart(result, 'traceability').series[0].values, [50, 0]);
  assert.deepEqual(chart(result, 'traceability').series[1].values, [1, 0]);
  assert.deepEqual(chart(result, 'reverts').series[0].values, [1, 0]);
  assert.deepEqual(chart(result, 'reverts').series[1].values, [50, 0]);
  assert.deepEqual(chart(result, 'outside-hours').series.map((series) => series.values), [[0, 50], [50, 0]]);
  assert.deepEqual(chart(result, 'line-churn').series.map((series) => series.values), [[80, 50], [-20, -15], [0.25, 0.3]]);
  assert.deepEqual(chart(result, 'top-reviewers').labels, ['bob', 'cara']);
  assert.deepEqual(chart(result, 'top-reviewers').series[0].values, [2, 2]);
  assert.deepEqual(chart(result, 'top-authors').labels, ['eve']);
  assert.deepEqual(chart(result, 'merge-ownership').series.map((series) => series.label), [
    'mine, merged by me', 'mine, merged by others', "others' (reviewed by me), merged by me",
  ]);
  assert.deepEqual(chart(result, 'merge-heatmap').labels, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.deepEqual(chart(result, 'merge-heatmap').series.map((series) => series.label), [
    ...Array.from({ length: 24 }, (_, index) => `${23 - index}:00`),
  ]);
  assert.equal(chart(result, 'merge-heatmap').series[6].values[6], 1); // Sunday 17:00 local.
  assert.equal(chart(result, 'merge-heatmap').series[11].values[2], 1); // Wednesday 12:00 local.
  assert.equal(chart(result, 'merge-heatmap').series[21].values[0], 1); // Monday 02:00 local.
});

test('counts standalone agent signatures as AI assistance without inventing a co-author', () => {
  const marker = 'Agent on behalf of @example-user';
  const agentOnly = summarizeCoAuthors(['feat: update\n\n' + marker], config.aiCoauthorPattern);
  const both = summarizeCoAuthors([
    marker + '\r\nCo-authored-by: Claude Opus 5 <claude@example.test>',
  ], config.aiCoauthorPattern);
  const prose = summarizeCoAuthors(['This mentions ' + marker], config.aiCoauthorPattern);
  assert.equal(agentOnly.hasAgentSignature, true);
  assert.equal(agentOnly.aiCommits, 1);
  assert.deepEqual(Object.keys(agentOnly.coAuthorCommitCounts), []);
  assert.equal(both.hasAgentSignature, true);
  assert.equal(both.aiCommits, 1);
  assert.equal(prose.hasAgentSignature, false);
  assert.equal(prose.aiCommits, 0);

  const prs = [agentOnly, both, prose].map(summary => ({
    mergedAt: '2025-01-06T12:00:00Z',
    ...summary,
  }));
  const ai = chart(buildDashboard({ github: { prs } }, config), 'ai-coauthors');
  assert.deepEqual(ai.series.map(({ label, values }) => [label, values[0]]), [
    ['Agent (model not specified)', 1],
    ['Claude Opus 5', 1],
    ['no AI trailer', 1],
    ['AI-assisted rate', (2 / 3) * 100],
  ]);
});

test('unknown observations stay null while unavailable panels have no series', () => {
  const result = buildDashboard({
    github: {
      prs: [{ platform: 'github', repo: 'org/empty-details', author: 'alice', title: 'misc: minimal', mergedAt: '2025-03-01T12:00:00Z' }],
      reviewed_prs: [],
    },
    gitlab: { prs: [] },
  }, config);
  assert.deepEqual(chart(result, 'ai-coauthors').series, []);
  assert.deepEqual(chart(result, 'merge-ownership').series, []);
  assert.deepEqual(chart(result, 'review-response').series.map((series) => series.values), [[null], [null]]);
  assert.deepEqual(chart(result, 'top-reviewers').labels, []);
  assert.deepEqual(chart(result, 'top-reviewers').series[0].values, []);
  assert.deepEqual(chart(result, 'top-authors').labels, []);
  assert.deepEqual(chart(result, 'traceability').series[0].values, [0]);
  assert.deepEqual(result.audit.weekly.reworkEligible, [1]); // omitted legacy fields default to false, not unknown.
  assert.deepEqual(result.audit.weekly.selfMergeEligible, [1]);
});

test('empty merged snapshots have no charts and preserve reviewed totals without mutating inputs', () => {
  const noMergeGithub = {
    reviewed_prs_scope: 'merged_only', prs: [],
    reviewed_prs: [{ author: 'eve', createdAt: '2025-01-01T00:00:00Z', myReviewDate: '2025-01-02T00:00:00Z' }],
  };
  const original = structuredClone(noMergeGithub);
  const result = buildDashboard({ github: noMergeGithub, gitlab: { prs: github.prs } }, {
    ...config, gitlab: { ...config.gitlab, enabled: false },
  });
  assert.deepEqual(result.charts, []);
  assert.equal(result.context.gitlabIncluded, false);
  assert.equal(result.audit.totals.reviewed, 1);
  assert.equal(result.audit.totals.repositories, 0);
  assert.deepEqual(result.context.coverage, { from: '2025-01-02', to: '2025-01-02' });
  assert.equal(result.audit.totals.githubMerged, 0);
  assert.equal(result.audit.totals.gitlabMerged, 0);
  assert.equal(result.audit.totals.peakDay, null);
  assert.equal(result.audit.totals.peakMerges, 0);
  assert.deepEqual(noMergeGithub, original);
});
