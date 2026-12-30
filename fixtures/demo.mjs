// Invented users, repositories, and dates. No service requests or real records.
const repositories = ['example-org/api', 'example-org/web', 'example-org/docs', 'example-org/infra', 'example-team/web'];
const people = ['sample-ada', 'sample-sam', 'sample-morgan', 'sample-jules'];
const titles = ['feat(api): add example filter', 'fix: correct sample totals', 'refactor: isolate calculation',
  'perf: reuse sample lookup', 'chore: update example dependencies', 'docs: explain the demo', 'Revert example flag'];

const hour = 3600 * 1000;
const day = 24 * hour;
const start = Date.UTC(2025, 10, 17);
const iso = timestamp => new Date(timestamp).toISOString();

const prs = Array.from({ length: 87 }, (_, i) => {
  const merged = start + (i * 2 + (i % 5)) * day + ((i * 11 + 9) % 24) * hour;
  const created = merged - (4 + (i * 7) % 130) * hour;
  const first = created + (i % 4) * hour;
  const repo = repositories[(i * i + i + Math.floor(i / 7)) % repositories.length];
  const reviewers = i % 10 === 0 ? [] : i % 3 === 0 ? [people[i % 4], people[(i + 1) % 4]] : [people[i % 4]];
  return {
    platform: 'github',
    title: titles[(i * 3 + Math.floor(i / 10)) % titles.length],
    url: `https://github.com/${repo}/pull/${i + 1}`,
    repo, author: 'example-user',
    createdAt: iso(created),
    mergedAt: iso(merged),
    firstCommitDate: iso(created - (i % 22) * hour),
    firstReviewDate: reviewers.length ? iso(first) : null,
    firstApprovalDate: reviewers.length ? iso(first + hour) : null,
    mergedBy: i % 3 === 0 ? people[i % 4] : 'example-user',
    additions: 5 + (i * (i % 11 + 1)) % 980,
    deletions: 3 + (i * 13) % 340,
    totalCommits: i % 8 + 1,
    reviewers,
    hadChangesRequested: i % 11 === 0,
    selfMerged: reviewers.length === 0,
    ...(i < 10 ? {} : { coAuthorCommitCounts: i % 3 === 0 ? { 'Claude Example': 1 }
      : i % 4 === 0 ? { 'Copilot Example': 2 } : {} }),
  };
}).sort((a, b) => a.mergedAt.localeCompare(b.mergedAt));

const reviewed_prs = Array.from({ length: 108 }, (_, i) => {
  const review = start + i * (36 * hour) + ((i * 5) % 8) * hour;
  const repo = repositories[i % repositories.length];
  return {
    title: 'feat: add illustrative behavior',
    url: `https://github.com/${repo}/pull/${1000 + i}`,
    repo,
    author: people[i % people.length],
    createdAt: iso(review - (i % 36 + 1) * hour),
    myReviewDate: iso(review),
    mergedAt: i % 4 === 0 ? null : iso(review + 2 * hour),
    mergedBy: i % 5 === 0 ? 'example-user' : null,
    myReviewStates: [i % 3 === 0 ? 'COMMENTED' : 'APPROVED'],
  };
});

export const demoSnapshots = { github: { prs, reviewed_prs, reviewed_prs_scope: 'all_states' }, gitlab: null };
