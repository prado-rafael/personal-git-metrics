import { summarizeCoAuthors } from './coauthors.mjs';
import {
  dedupeByUrl,
  itemProgress,
  parseSince,
  requestGraphql,
  toUtcIso,
} from './common.mjs';

const PER_PAGE = 100;
const DETAIL_VERSION = 2;

const ENRICH_QUERY = `
  query($fullPath: ID!, $iid: String!, $after: String) {
    project(fullPath: $fullPath) {
      mergeRequest(iid: $iid) {
        diffStatsSummary { additions deletions fileCount }
        mergeUser { username }
        commits(first: 100, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes { authoredDate message }
        }
      }
    }
  }
`;

function apiEndpoints(baseUrl) {
  if (!baseUrl) throw new TypeError('config.gitlab.baseUrl is required when GitLab is enabled');
  const base = new URL(baseUrl);
  const path = base.pathname.replace(/\/+$/, '').replace(/\/api\/v4$/, '');
  const originAndPath = `${base.origin}${path}`;
  return {
    rest: `${originAndPath}/api/v4`,
    graphql: `${originAndPath}/api/graphql`,
  };
}

function fullPath(mr) {
  const reference = mr.references?.full || '';
  return reference.split('!', 1)[0] || '';
}

function baseRecord(mr) {
  const repository = fullPath(mr);
  if (!repository || !mr.web_url) throw new Error('GitLab returned a merge request without its project path or URL');
  return {
    platform: 'gitlab',
    author: mr.author?.username || '',
    title: mr.title || '',
    url: mr.web_url,
    repo: repository,
    createdAt: toUtcIso(mr.created_at),
    mergedAt: toUtcIso(mr.merged_at),
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    totalCommits: 0,
    firstCommitDate: null,
    mergedBy: mr.merge_user?.username || mr.merged_by?.username || null,
    firstReviewDate: null,
    firstApprovalDate: null,
    reviewRounds: null,
    hadChangesRequested: null,
    selfMerged: null,
    reviewers: null,
    _iid: mr.iid,
  };
}

async function getCommits({ fetchImpl, graphqlUrl, token, repository, iid }) {
  const nodes = [];
  let after = null;
  while (true) {
    const data = await requestGraphql(fetchImpl, {
      url: graphqlUrl,
      token,
      query: ENRICH_QUERY,
      variables: { fullPath: repository, iid: String(iid), after },
    });
    const mergeRequest = data.project?.mergeRequest;
    if (!mergeRequest) throw new Error(`GitLab returned no details for merge request ${repository}!${iid}`);
    const connection = mergeRequest.commits || {};
    nodes.push(...(connection.nodes || []));
    const pageInfo = connection.pageInfo || {};
    if (!pageInfo.hasNextPage) {
      return { nodes, mergeRequest };
    }
    if (!pageInfo.endCursor) throw new Error(`GitLab commit pagination omitted a cursor for ${repository}!${iid}`);
    after = pageInfo.endCursor;
  }
}

async function enrich(record, { fetchImpl, graphqlUrl, token, aiPattern }) {
  const iid = record._iid || record.url.replace(/\/+$/, '').split('/').at(-1);
  if (!record.repo || !iid) throw new Error(`GitLab returned an incomplete merge request: ${record.url}`);
  const { nodes, mergeRequest } = await getCommits({ fetchImpl, graphqlUrl, token, repository: record.repo, iid });
  const stats = mergeRequest.diffStatsSummary || {};
  const dates = nodes.map((node) => node.authoredDate).filter(Boolean).map(toUtcIso);
  const messages = nodes.map((node) => node.message || '');
  const coauthors = summarizeCoAuthors(messages, aiPattern);

  record.additions = Number(stats.additions) || 0;
  record.deletions = Number(stats.deletions) || 0;
  record.changedFiles = Number(stats.fileCount) || 0;
  record.totalCommits = dates.length;
  record.firstCommitDate = dates.length ? dates.reduce((earliest, value) => Date.parse(value) < Date.parse(earliest) ? value : earliest) : null;
  record.mergedBy = mergeRequest.mergeUser?.username || record.mergedBy;
  record.coAuthorCommitCounts = coauthors.coAuthorCommitCounts;
  record.hasAgentSignature = coauthors.hasAgentSignature;
  record.aiCommits = coauthors.aiCommits;
  record.commitsScanned = coauthors.commitsScanned;
  record.detailVersion = DETAIL_VERSION;
  delete record._iid;
  return record;
}

async function getMergedRequests({ fetchImpl, restUrl, token, username, since, onProgress }) {
  onProgress?.('[GitLab] Searching merged MRs...');
  const records = [];
  let page = 1;
  while (true) {
    const url = new URL(`${restUrl}/merge_requests`);
    url.search = new URLSearchParams({
      author_username: username,
      state: 'merged',
      scope: 'all',
      per_page: String(PER_PAGE),
      page: String(page),
      order_by: 'updated_at',
      updated_after: since.toISOString(),
    });
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response || response.ok === false || (response.status != null && response.status >= 400)) {
      const status = response?.status == null ? 'unknown status' : `HTTP ${response.status}`;
      throw new Error(`GitLab merge request discovery failed (${status})`);
    }
    let batch;
    try {
      batch = await response.json();
    } catch {
      throw new Error('GitLab merge request discovery returned invalid JSON');
    }
    if (!Array.isArray(batch)) throw new Error('GitLab merge request discovery returned an invalid page');
    for (const mr of batch) {
      if (!mr.merged_at) continue;
      const record = baseRecord(mr);
      if (record.mergedAt >= since.toISOString()) records.push(record);
    }
    onProgress?.(`[GitLab] Search page ${page}: ${records.length} matching MRs so far`);
    const nextPage = response.headers?.get?.('X-Next-Page');
    if (nextPage) {
      const next = Number(nextPage);
      if (!Number.isSafeInteger(next) || next <= page) throw new Error('GitLab returned an invalid pagination cursor');
      page = next;
    } else if (batch.length === PER_PAGE) {
      page += 1;
    } else {
      break;
    }
  }
  return records;
}

export async function collectGitLab(config, {
  fetchImpl,
  token,
  now,
  period = config.period,
  aiCoauthorPattern = config.aiCoauthorPattern,
  baseUrl = config.baseUrl,
  onProgress,
}) {
  if (!config?.enabled) return { prs: [] };
  if (!config.username) throw new TypeError('config.gitlab.username is required when GitLab is enabled');
  if (typeof aiCoauthorPattern !== 'string') throw new TypeError('config.aiCoauthorPattern must be a string');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  if (!token) throw new Error('GitLab token is required in GITLAB_TOKEN');
  const since = parseSince(period?.since);
  if (since.getTime() > now.getTime()) return { prs: [] };
  const endpoints = apiEndpoints(baseUrl);
  const discovered = await getMergedRequests({
    fetchImpl,
    restUrl: endpoints.rest,
    token,
    username: config.username,
    since,
    onProgress,
  });
  const prs = [];
  const reportDetails = itemProgress(onProgress, '[GitLab] Fetching MR details', discovered.length);
  for (const [index, record] of discovered.entries()) {
    prs.push(await enrich(record, {
      fetchImpl,
      graphqlUrl: endpoints.graphql,
      token,
      aiPattern: aiCoauthorPattern,
    }));
    reportDetails(index + 1);
  }
  const unique = dedupeByUrl(prs);
  unique.sort((a, b) => String(a.mergedAt || a.createdAt).localeCompare(String(b.mergedAt || b.createdAt)));
  return { prs: unique };
}
