import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSnapshots } from '../src/collect.mjs';
import { requestGraphql } from '../src/collect/common.mjs';

const now = new Date('2025-12-10T12:00:00.000Z');
const config = {
  github: { username: 'sample-author', organization: 'sample-org' },
  gitlab: { enabled: false, username: null, baseUrl: 'https://gitlab.example' },
  period: { since: '2025-12-01' },
  timeZone: 'UTC',
  businessHours: [8, 19],
  jiraKeyPattern: null,
  botReviewers: ['ci-bot'],
  aiCoauthorPattern: 'assistant',
  sizeBuckets: [['S', null]],
  milestones: [],
  presentation: { rollingWeeks: 4, topRepositories: 5, topPeople: 5 },
};

function response(payload, headers = new Map()) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    headers: { get: (name) => headers.get(name) || null },
  };
}

function graphqlPayload(body) {
  return JSON.parse(body.body);
}

test('collectSnapshots fetches authored detail and all submitted reviews with pagination', async () => {
  const requests = [];
  const progress = [];
  const fetchImpl = async (url, init) => {
    assert.equal(init.redirect, 'error');
    const request = { url: String(url), ...graphqlPayload(init) };
    requests.push(request);
    const query = request.query;
    const searchQuery = request.variables.searchQuery;

    if (query.includes('query($searchQuery: String!') && searchQuery.includes('is:merged')) {
      return response({ data: { search: {
        issueCount: 1,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          title: 'feat: synthetic update',
          url: 'https://github.com/sample-org/sample-repo/pull/7',
          createdAt: '2025-12-02T09:00:00-03:00',
          mergedAt: '2025-12-06T10:00:00Z',
          additions: 12,
          deletions: 3,
          changedFiles: 2,
          repository: { nameWithOwner: 'sample-org/sample-repo' },
          author: { login: 'sample-author' },
        }],
      } } });
    }

    if (query.includes('query($searchQuery: String!')) {
      return response({ data: { search: {
        issueCount: 2,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          title: 'fix: synthetic reviewed item',
          url: 'https://github.com/sample-org/sample-repo/pull/8',
          createdAt: '2025-12-01T10:00:00Z',
          mergedAt: null,
          additions: 2,
          deletions: 1,
          changedFiles: 1,
          repository: { nameWithOwner: 'sample-org/sample-repo' },
          author: { login: 'another-author' },
          mergedBy: null,
          reviews: {
            pageInfo: { hasNextPage: true, endCursor: 'review-cursor' },
            nodes: [{ submittedAt: '2025-12-04T15:00:00Z', state: 'APPROVED' }],
          },
        }, {
          title: 'fix: synthetic merged review',
          url: 'https://github.com/sample-org/sample-repo/pull/9',
          createdAt: '2025-12-01T10:00:00Z',
          mergedAt: '2025-12-07T10:00:00Z',
          repository: { nameWithOwner: 'sample-org/sample-repo' },
          author: { login: 'another-author' },
          mergedBy: { login: 'sample-author' },
          reviews: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ submittedAt: '2025-12-06T10:00:00Z', state: 'APPROVED' }],
          },
        }],
      } } });
    }

    if (query.includes('author: $reviewer')) {
      assert.equal(request.variables.after, 'review-cursor');
      return response({ data: { repository: { pullRequest: { reviews: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{ submittedAt: '2025-12-03T15:00:00-03:00', state: 'COMMENTED' }],
      } } } } });
    }

    if (query.includes('commits(first: 100)')) {
      return response({ data: { repository: { pullRequest: {
        mergedBy: { login: 'merge-user' },
        commits: {
          totalCount: 2,
          pageInfo: { hasNextPage: true, endCursor: 'commit-cursor' },
          nodes: [{ commit: {
            committedDate: '2025-12-02T08:00:00Z',
            message: 'Co-Authored-By: Synthetic Assistant <assistant@example.test>\nCo-Authored-By: Dev One <dev@example.test>',
          } }],
        },
        reviews: {
          totalCount: 4,
          pageInfo: { hasNextPage: true, endCursor: 'authored-review-cursor' },
          nodes: [
            { createdAt: '2025-12-03T09:00:00Z', state: 'CHANGES_REQUESTED', author: { login: 'reviewer' } },
            { createdAt: '2025-12-02T10:00:00Z', state: 'APPROVED', author: { login: 'sample-author' } },
            { createdAt: '2025-12-02T11:00:00Z', state: 'COMMENTED', author: { login: 'ci-bot' } },
          ],
        },
      } } } });
    }

    if (query.includes('commits(first: 100, after: $after)')) {
      return response({ data: { repository: { pullRequest: {
        commits: {
          totalCount: 2,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{ commit: { committedDate: '2025-12-03T10:00:00Z', message: 'second commit' } }],
        },
      } } } });
    }

    if (query.includes('reviews(first: 100, after: $after)')) {
      return response({ data: { repository: { pullRequest: {
        reviews: {
          totalCount: 4,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{ createdAt: '2025-12-05T10:00:00Z', state: 'APPROVED', author: { login: 'approver' } }],
        },
      } } } });
    }

    assert.fail(`Unexpected GitHub request: ${query}`);
  };

  const snapshots = await collectSnapshots(config, {
    fetchImpl,
    env: { GH_TOKEN: 'synthetic-token' },
    now,
    onProgress: (message) => progress.push(message),
  });

  assert.deepEqual(progress, [
    '[GitHub] Searching authored PRs (2025-12-01 to 2025-12-10)...',
    '[GitHub] Searching reviewed PRs (2025-12-01 to 2025-12-10)...',
    '[GitHub] Searching authored PRs (2025-12-01 to 2025-12-10): 1/1 results received',
    '[GitHub] Searching reviewed PRs (2025-12-01 to 2025-12-10): 2/2 results received',
    '[GitHub] Processing reviewed PRs: 0/2 complete (2 left)',
    '[GitHub] Processing reviewed PRs: 1/2 complete (1 left)',
    '[GitHub] Processing reviewed PRs: 2/2 complete (0 left)',
    '[GitHub] Fetching authored PR details: 0/1 complete (1 left)',
    '[GitHub] Fetching authored PR details: 1/1 complete (0 left)',
  ]);
  assert.equal(snapshots.github.prs.length, 1);
  const authored = snapshots.github.prs[0];
  assert.equal(authored.createdAt, '2025-12-02T12:00:00.000Z');
  assert.equal(authored.firstCommitDate, '2025-12-02T08:00:00.000Z');
  assert.equal(authored.firstReviewDate, '2025-12-03T09:00:00.000Z');
  assert.equal(authored.firstApprovalDate, '2025-12-05T10:00:00.000Z');
  assert.equal(authored.totalCommits, 2);
  assert.equal(authored.totalReviews, 4);
  assert.equal(authored.reviewRounds, 2);
  assert.deepEqual(authored.reviewers, ['approver', 'reviewer']);
  assert.equal(authored.selfMerged, false);
  assert.equal(authored.aiCommits, 1);
  assert.equal(authored.commitsScanned, 2);
  assert.equal(authored.coAuthorCommitCounts['Synthetic Assistant'], 1);
  assert.equal(authored.coAuthorCommitCounts['Dev One'], 1);

  assert.equal(snapshots.github.reviewed_prs.length, 2);
  assert.equal(snapshots.github.reviewed_prs[1].mergedBy, 'sample-author');
  const reviewed = snapshots.github.reviewed_prs[0];
  assert.equal(reviewed.mergedAt, null);
  assert.equal(reviewed.myReviewDate, '2025-12-03T18:00:00.000Z');
  assert.deepEqual(reviewed.myReviewStates, ['COMMENTED', 'APPROVED']);
  assert.equal(snapshots.github.reviewed_prs_scope, 'all_states');
  assert.equal(snapshots.gitlab.prs.length, 0);
  assert.ok(requests.every((request) => request.url === 'https://api.github.com/graphql'));
  assert.ok(requests.every((request) => request.query && request.variables));
  assert.deepEqual(requests.flatMap(request => request.variables.searchQuery ?? []).sort(), [
    'is:pr is:merged author:sample-author org:sample-org merged:2025-12-01..2025-12-10',
    'is:pr reviewed-by:sample-author -author:sample-author org:sample-org updated:2025-12-01..2025-12-10',
  ]);
});

test('GitHub reviewed search retries empty pages with the same cursor and a smaller page size', async () => {
  const requests = [];
  const progress = [];
  const nodes = Array.from({ length: 76 }, (_, index) => ({
    url: `https://github.com/sample-org/sample-repo/pull/${index + 1}`,
    repository: { nameWithOwner: 'sample-org/sample-repo' },
    author: { login: 'another-author' },
    reviews: { nodes: [{ submittedAt: '2025-12-04T15:00:00Z', state: 'APPROVED' }] },
  }));
  const snapshots = await collectSnapshots(config, {
    fetchImpl: async (_url, init) => {
      const { variables } = graphqlPayload(init);
      const { reviewer, first, after } = variables;
      if (!reviewer) return response({ data: { search: { issueCount: 0, nodes: [] } } });
      requests.push(variables);
      if (first === 100 || (first === 50 && after !== null)) return response({ data: null });
      const offset = Number(after ?? 0);
      return response({ data: { search: {
        issueCount: nodes.length,
        nodes: nodes.slice(offset, offset + first),
        pageInfo: { hasNextPage: offset + first < nodes.length, endCursor: String(offset + first) },
      } } });
    },
    env: { GITHUB_TOKEN: 'synthetic-token' },
    now,
    onProgress: (message) => progress.push(message),
  });

  assert.deepEqual(requests.map(({ first, after }) => [first, after]), [
    [100, null], [50, null], [50, '50'], [25, '50'], [25, '75'],
  ]);
  assert.ok(requests.every(({ searchQuery }) => searchQuery === requests[0].searchQuery));
  assert.deepEqual(snapshots.github.reviewed_prs.map(({ url }) => url), nodes.map(({ url }) => url));
  assert.deepEqual(progress.filter((line) => line.includes('retrying')), [
    '[GitHub] Searching reviewed PRs (2025-12-01 to 2025-12-10): GitHub returned no data on page 1; retrying with 50 PRs per page',
    '[GitHub] Searching reviewed PRs (2025-12-01 to 2025-12-10): GitHub returned no data on page 2; retrying with 25 PRs per page',
  ]);
});

test('GitHub reviewed search fails after bounded retries and does not retry explicit API errors', async () => {
  for (const [payload, expectedSizes, expectedError] of [
    [{}, [100, 50, 25], 'GraphQL request returned no data'],
    [{ data: { search: { issueCount: 0, nodes: [] } }, errors: [{ message: 'synthetic partial result' }] }, [100], 'GraphQL request failed: synthetic partial result'],
    [{ message: 'synthetic rate limit' }, [100], 'GraphQL request failed: synthetic rate limit'],
  ]) {
    const sizes = [];
    await assert.rejects(() => collectSnapshots(config, {
      fetchImpl: async (_url, init) => {
        const { variables } = graphqlPayload(init);
        if (!variables.reviewer) return response({ data: { search: { issueCount: 0, nodes: [] } } });
        sizes.push(variables.first);
        return response(payload);
      },
      env: { GITHUB_TOKEN: 'synthetic-token' },
      now,
    }), {
      message: `[GitHub] Searching reviewed PRs (2025-12-01 to 2025-12-10), page 1 (${expectedSizes.at(-1)} PRs per page): ${expectedError}`,
    });
    assert.deepEqual(sizes, expectedSizes);
  }
});

test('collectSnapshots fetches optional GitLab MRs and preserves unavailable review metrics', async () => {
  const calls = [];
  const progress = [];
  const fetchImpl = async (url, init) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.hostname === 'api.github.com') {
      return response({ data: { search: {
        issueCount: 0,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [],
      } } });
    }
    if (target.pathname.endsWith('/api/v4/merge_requests')) {
      assert.equal(target.searchParams.get('scope'), 'all');
      assert.equal(target.searchParams.get('author_username'), 'sample-user');
      assert.equal(target.searchParams.get('updated_after'), '2025-12-01T00:00:00.000Z');
      assert.equal(init.headers.Authorization, 'Bearer gitlab-test-token');
      return response([{
        iid: 42,
        title: 'fix: a synthetic MR',
        web_url: 'https://gitlab.example/group/project/-/merge_requests/42',
        references: { full: 'group/project!42' },
        author: { username: 'sample-user' },
        created_at: '2025-12-02T12:00:00+02:00',
        merged_at: '2025-12-04T10:00:00Z',
        merge_user: { username: 'merger' },
      }]);
    }
    if (target.pathname.endsWith('/api/graphql')) {
      assert.equal(progress.filter((line) => line.startsWith('[GitLab]')).at(-1), '[GitLab] Fetching MR details: 0/1 complete (1 left)');
      assert.equal(init.headers.Authorization, 'Bearer gitlab-test-token');
      const { variables } = graphqlPayload(init);
      if (variables.after == null) {
        return response({ data: { project: { mergeRequest: {
          diffStatsSummary: { additions: 9, deletions: 4, fileCount: 3 },
          mergeUser: { username: 'graphql-merger' },
          commits: {
            pageInfo: { hasNextPage: true, endCursor: 'commit-cursor' },
            nodes: [{ authoredDate: '2025-12-01T08:00:00-03:00', message: 'base commit' }],
          },
        } } } });
      }
      return response({ data: { project: { mergeRequest: {
        diffStatsSummary: { additions: 9, deletions: 4, fileCount: 3 },
        mergeUser: { username: 'graphql-merger' },
        commits: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{ authoredDate: '2025-12-02T08:00:00Z', message: 'Co-Authored-By: Synthetic Assistant <assistant@example.test>' }],
        },
      } } } });
    }
    assert.fail(`Unexpected GitLab request: ${target}`);
  };

  const snapshots = await collectSnapshots({
    ...config,
    gitlab: { enabled: true, username: 'sample-user', baseUrl: 'https://gitlab.example' },
  }, {
    fetchImpl,
    env: { GITHUB_TOKEN: 'synthetic-token', GITLAB_TOKEN: 'gitlab-test-token' },
    now,
    onProgress: (message) => progress.push(message),
  });

  assert.deepEqual(progress.filter((line) => line.startsWith('[GitLab]')), [
    '[GitLab] Searching merged MRs...',
    '[GitLab] Search page 1: 1 matching MRs so far',
    '[GitLab] Fetching MR details: 0/1 complete (1 left)',
    '[GitLab] Fetching MR details: 1/1 complete (0 left)',
  ]);
  assert.equal(snapshots.gitlab.prs.length, 1);
  const mr = snapshots.gitlab.prs[0];
  assert.equal(mr.repo, 'group/project');
  assert.equal(mr.createdAt, '2025-12-02T10:00:00.000Z');
  assert.equal(mr.totalCommits, 2);
  assert.equal(mr.firstCommitDate, '2025-12-01T11:00:00.000Z');
  assert.equal(mr.additions, 9);
  assert.equal(mr.deletions, 4);
  assert.equal(mr.changedFiles, 3);
  assert.equal(mr.mergedBy, 'graphql-merger');
  assert.equal(mr.firstReviewDate, null);
  assert.equal(mr.firstApprovalDate, null);
  assert.equal(mr.reviewRounds, null);
  assert.equal(mr.hadChangesRequested, null);
  assert.equal(mr.selfMerged, null);
  assert.equal(mr.reviewers, null);
  assert.equal(mr.aiCommits, 1);
  assert.equal(mr.commitsScanned, 2);
  assert.equal(calls.length, 5);
});

test('without an organization, searches all accessible repos from the configured date regardless of milestones', async () => {
  const queries = [];
  const snapshots = await collectSnapshots({
    ...config,
    github: { ...config.github, organization: null },
    period: { since: '2025-10-15' },
    milestones: [{ date: '2025-11-05', label: 'synthetic milestone', color: '#000' }],
  }, {
    fetchImpl: async (_url, init) => {
      const { variables } = graphqlPayload(init);
      queries.push(variables.searchQuery);
      return response({ data: { search: {
        issueCount: 0,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [],
      } } });
    },
    env: { GITHUB_TOKEN: 'synthetic-token' },
    now,
  });
  assert.deepEqual(snapshots.github.prs, []);
  assert.deepEqual(queries.sort(), [
    'is:pr is:merged author:sample-author merged:2025-10-15..2025-12-10',
    'is:pr reviewed-by:sample-author -author:sample-author updated:2025-10-15..2025-12-10',
  ]);
});

test('GraphQL retries a gateway error with the same request', async () => {
  const requests = [];
  const data = { project: { id: 'synthetic-id' } };
  const actual = await requestGraphql(async (url, init) => {
    requests.push({ url, body: init.body });
    return requests.length === 1 ? new Response('Bad Gateway', { status: 502 }) : response({ data });
  }, {
    url: 'https://gitlab.example/api/graphql',
    token: 'synthetic-token',
    query: 'query($path: ID!) { project(fullPath: $path) { id } }',
    variables: { path: 'sample/project' },
  });
  assert.deepEqual(actual, data);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0], requests[1]);
});

test('GraphQL reports the host after three gateway failures and does not retry a 401', async () => {
  for (const [status, expectedAttempts] of [[502, 3], [401, 1]]) {
    let attempts = 0;
    await assert.rejects(() => requestGraphql(async () => {
      attempts += 1;
      return new Response(null, { status });
    }, {
      url: 'https://api.github.com/graphql',
      token: 'synthetic-token',
      query: '{ viewer { login } }',
    }), { message: `GraphQL request to api.github.com failed (HTTP ${status})` });
    assert.equal(attempts, expectedAttempts);
  }
});

test('collection fails explicitly on incomplete API coverage and does not accept config tokens', async () => {
  let called = false;
  await assert.rejects(() => collectSnapshots(config, {
    fetchImpl: async () => {
      called = true;
      return response({ errors: [{ message: 'synthetic failure' }] });
    },
    env: {},
    now,
  }), /GitHub token is required/);
  assert.equal(called, false);

  await assert.rejects(() => collectSnapshots(config, {
    fetchImpl: async () => response({ errors: [{ message: 'synthetic failure' }] }),
    env: { GITHUB_TOKEN: 'synthetic-token' },
    now,
  }), /GraphQL request failed: synthetic failure/);
});
