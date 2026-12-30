import { summarizeCoAuthors } from './coauthors.mjs';
import {
  dedupeByUrl,
  GraphqlNoDataError,
  itemProgress,
  parseSince,
  requestGraphql,
  toUtcIso,
} from './common.mjs';

const SEARCH_QUERY = `
  query($searchQuery: String!, $first: Int!, $after: String) {
    search(query: $searchQuery, type: ISSUE, first: $first, after: $after) {
      issueCount
      pageInfo { hasNextPage endCursor }
      nodes {
        ... on PullRequest {
          title url createdAt mergedAt additions deletions changedFiles
          repository { nameWithOwner }
          author { login }
        }
      }
    }
  }
`;

const REVIEWED_SEARCH_QUERY = `
  query($searchQuery: String!, $first: Int!, $after: String, $reviewer: String!) {
    search(query: $searchQuery, type: ISSUE, first: $first, after: $after) {
      issueCount
      pageInfo { hasNextPage endCursor }
      nodes {
        ... on PullRequest {
          title url createdAt mergedAt additions deletions changedFiles
          repository { nameWithOwner }
          author { login }
          mergedBy { login }
          reviews(first: 100, author: $reviewer, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) {
            pageInfo { hasNextPage endCursor }
            nodes { submittedAt state }
          }
        }
      }
    }
  }
`;

const AUTHORED_DETAIL_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        mergedBy { login }
        commits(first: 100) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { commit { committedDate message } }
        }
        reviews(first: 100) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { createdAt state author { login } }
        }
      }
    }
  }
`;

const COMMIT_PAGE_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!, $after: String!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        commits(first: 100, after: $after) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { commit { committedDate message } }
        }
      }
    }
  }
`;

const REVIEW_PAGE_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!, $after: String!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        reviews(first: 100, after: $after) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { createdAt state author { login } }
        }
      }
    }
  }
`;

const REVIEWED_PAGE_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!, $reviewer: String!, $after: String!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        reviews(first: 100, after: $after, author: $reviewer, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) {
          pageInfo { hasNextPage endCursor }
          nodes { submittedAt state }
        }
      }
    }
  }
`;

const DETAIL_VERSION = 2;

function login(node) {
  return node?.login || '';
}

function connection(node) {
  return node || { nodes: [], pageInfo: { hasNextPage: false, endCursor: null }, totalCount: 0 };
}

function isBot(loginName, configuredBots) {
  const normalized = (loginName || '').toLowerCase();
  return normalized.endsWith('[bot]') || configuredBots.has(normalized);
}

function searchText({ username, scope, since, until, reviewed }) {
  const dateField = reviewed ? 'updated' : 'merged';
  const qualifiers = ['is:pr'];
  if (!reviewed) qualifiers.push('is:merged');
  qualifiers.push(reviewed ? `reviewed-by:${username}` : `author:${username}`);
  if (reviewed) qualifiers.push(`-author:${username}`);
  if (scope) qualifiers.push(scope);
  qualifiers.push(`${dateField}:${since}..${until}`);
  return qualifiers.join(' ');
}

function toRecord(node) {
  if (!node) throw new Error('GitHub search returned an empty pull request record');
  const repository = node.repository?.nameWithOwner || '';
  if (!node.url || !repository) throw new Error('GitHub search returned a pull request without its URL or repository');
  return {
    author: login(node.author),
    title: node.title || '',
    url: node.url || '',
    repo: repository,
    createdAt: toUtcIso(node.createdAt),
    mergedAt: toUtcIso(node.mergedAt),
    additions: Number(node.additions) || 0,
    deletions: Number(node.deletions) || 0,
    changedFiles: Number(node.changedFiles) || 0,
  };
}

function ownerAndRepo(repo) {
  const parts = repo.split('/');
  if (parts.length !== 2 || parts.some((part) => !part)) {
    throw new Error(`GitHub returned an invalid repository name: ${repo || '(empty)'}`);
  }
  return parts;
}

function numberFromUrl(url) {
  const value = Number(url?.replace(/\/+$/, '').split('/').at(-1));
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('GitHub returned an invalid pull request URL');
  return value;
}

async function graphql(fetchImpl, endpoint, token, query, variables) {
  return requestGraphql(fetchImpl, { url: endpoint, token, query, variables });
}

async function searchWindow({ fetchImpl, endpoint, token, username, scope, start, end, reviewed, onProgress }) {
  const label = `[GitHub] Searching ${reviewed ? 'reviewed' : 'authored'} PRs (${start} to ${end})`;
  onProgress?.(`${label}...`);
  const query = reviewed ? REVIEWED_SEARCH_QUERY : SEARCH_QUERY;
  const searchQuery = searchText({ username, scope, since: start, until: end, reviewed });
  const variables = { searchQuery };
  if (reviewed) variables.reviewer = username;

  // The reviewed search also loads nested reviews, so shrink only those pages on an empty response.
  const pageSizes = reviewed ? [100, 50, 25] : [100];
  let sizeIndex = 0;
  const fetchPage = async (after, pageNumber) => {
    while (true) {
      const first = pageSizes[sizeIndex];
      try {
        return await graphql(fetchImpl, endpoint, token, query, { ...variables, first, after });
      } catch (error) {
        if (!(error instanceof GraphqlNoDataError) || sizeIndex === pageSizes.length - 1) {
          throw new Error(`${label}, page ${pageNumber} (${first} PRs per page): ${error.message}`, { cause: error });
        }
        sizeIndex += 1;
        onProgress?.(`${label}: GitHub returned no data on page ${pageNumber}; retrying with ${pageSizes[sizeIndex]} PRs per page`);
      }
    }
  };

  const firstPage = await fetchPage(null, 1);
  const firstSearch = firstPage.search;
  if (!firstSearch || !Number.isFinite(firstSearch.issueCount)) {
    throw new Error('GitHub search returned an incomplete result');
  }
  if (firstSearch.issueCount > 1000) {
    const firstDay = new Date(`${start}T00:00:00.000Z`);
    const lastDay = new Date(`${end}T00:00:00.000Z`);
    if (start === end) throw new Error(`GitHub search exceeds its 1000-result limit on ${start}`);
    const dayCount = Math.round((lastDay.getTime() - firstDay.getTime()) / (24 * 60 * 60 * 1000));
    const leftEnd = new Date(firstDay.getTime() + Math.floor(dayCount / 2) * 24 * 60 * 60 * 1000)
      .toISOString().slice(0, 10);
    const rightStart = new Date(Date.parse(`${leftEnd}T00:00:00.000Z`) + 24 * 60 * 60 * 1000)
      .toISOString().slice(0, 10);
    onProgress?.(`${label}: more than 1,000 results, splitting the date range`);
    const options = { fetchImpl, endpoint, token, username, scope, reviewed, onProgress };
    return [
      ...await searchWindow({ ...options, start, end: leftEnd }),
      ...await searchWindow({ ...options, start: rightStart, end }),
    ];
  }

  const results = [...(firstSearch.nodes || [])];
  const reportPage = () => onProgress?.(`${label}: ${results.length}/${firstSearch.issueCount} results received`);
  reportPage();
  let pageInfo = firstSearch.pageInfo || {};
  for (let pageNumber = 2; pageInfo.hasNextPage; pageNumber += 1) {
    if (!pageInfo.endCursor) throw new Error('GitHub search pagination omitted its cursor');
    const page = await fetchPage(pageInfo.endCursor, pageNumber);
    const next = page.search;
    if (!next) throw new Error('GitHub search pagination returned no results');
    results.push(...(next.nodes || []));
    reportPage();
    pageInfo = next.pageInfo || {};
  }
  if (results.length !== firstSearch.issueCount) {
    throw new Error('GitHub search pagination returned incomplete coverage');
  }
  return results;
}

async function getDetailPages({ fetchImpl, endpoint, token, owner, repo, number, field, firstConnection }) {
  const nodes = [...(firstConnection.nodes || [])];
  let pageInfo = firstConnection.pageInfo || {};
  const query = field === 'commits' ? COMMIT_PAGE_QUERY : REVIEW_PAGE_QUERY;
  while (pageInfo.hasNextPage) {
    if (!pageInfo.endCursor) throw new Error(`GitHub ${field} pagination omitted its cursor`);
    const data = await graphql(fetchImpl, endpoint, token, query, {
      owner, repo, number, after: pageInfo.endCursor,
    });
    const pullRequest = data.repository?.pullRequest;
    if (!pullRequest) throw new Error(`GitHub pull request disappeared during ${field} pagination`);
    const next = connection(pullRequest[field]);
    nodes.push(...(next.nodes || []));
    pageInfo = next.pageInfo || {};
  }
  if (nodes.some((node) => !node)) throw new Error(`GitHub returned an empty ${field} record for pull request ${number}`);
  if (Number.isFinite(firstConnection.totalCount) && nodes.length !== firstConnection.totalCount) {
    throw new Error(`GitHub returned incomplete ${field} details for pull request ${number}`);
  }
  return nodes;
}

async function detailAuthored(pr, { fetchImpl, endpoint, token, aiPattern, configuredBots }) {
  const [owner, repo] = ownerAndRepo(pr.repo);
  const number = numberFromUrl(pr.url);
  const data = await graphql(fetchImpl, endpoint, token, AUTHORED_DETAIL_QUERY, { owner, repo, number });
  const detail = data.repository?.pullRequest;
  if (!detail) throw new Error(`GitHub returned no details for pull request ${number}`);

  const commitsConnection = connection(detail.commits);
  const reviewsConnection = connection(detail.reviews);
  const [commits, reviews] = await Promise.all([
    getDetailPages({ fetchImpl, endpoint, token, owner, repo, number, field: 'commits', firstConnection: commitsConnection }),
    getDetailPages({ fetchImpl, endpoint, token, owner, repo, number, field: 'reviews', firstConnection: reviewsConnection }),
  ]);
  const messages = commits.map((node) => node?.commit?.message || '');
  const commitDates = commits.map((node) => node?.commit?.committedDate).filter(Boolean);
  const externalReviews = reviews.filter((review) => {
    const reviewer = login(review.author);
    return reviewer.toLowerCase() !== pr.author.toLowerCase() && !isBot(reviewer, configuredBots);
  });
  const sortedExternalReviews = [...externalReviews].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const reviewerNames = [...new Set(externalReviews.map((review) => login(review.author)).filter(Boolean))].sort();
  const coauthors = summarizeCoAuthors(messages, aiPattern);

  pr.firstCommitDate = commitDates.length
    ? toUtcIso(commitDates.reduce((earliest, value) => Date.parse(value) < Date.parse(earliest) ? value : earliest))
    : null;
  pr.firstReviewDate = toUtcIso(sortedExternalReviews[0]?.createdAt);
  pr.firstApprovalDate = toUtcIso(sortedExternalReviews.find((review) => review.state === 'APPROVED')?.createdAt);
  pr.totalCommits = Number(commitsConnection.totalCount) || commits.length;
  pr.reviewRounds = externalReviews.filter((review) => ['CHANGES_REQUESTED', 'APPROVED'].includes(review.state)).length;
  pr.totalReviews = Number(reviewsConnection.totalCount) || reviews.length;
  pr.hadChangesRequested = externalReviews.some((review) => review.state === 'CHANGES_REQUESTED');
  pr.hadExternalReview = externalReviews.length > 0;
  pr.selfMerged = !pr.hadExternalReview;
  pr.reviewers = reviewerNames;
  pr.mergedBy = login(detail.mergedBy) || null;
  pr.coAuthorCommitCounts = coauthors.coAuthorCommitCounts;
  pr.hasAgentSignature = coauthors.hasAgentSignature;
  pr.aiCommits = coauthors.aiCommits;
  pr.commitsScanned = coauthors.commitsScanned;
  pr.detailVersion = DETAIL_VERSION;
  return pr;
}

async function detailsForReviewed(pr, { fetchImpl, endpoint, token, username }) {
  const [owner, repo] = ownerAndRepo(pr.repo);
  const number = numberFromUrl(pr.url);
  let reviews = [...(pr._reviews?.nodes || [])];
  let pageInfo = pr._reviews?.pageInfo || {};
  while (pageInfo.hasNextPage) {
    if (!pageInfo.endCursor) throw new Error(`GitHub reviewed pull request ${number} omitted a review cursor`);
    const data = await graphql(fetchImpl, endpoint, token, REVIEWED_PAGE_QUERY, {
      owner, repo, number, reviewer: username, after: pageInfo.endCursor,
    });
    const pullRequest = data.repository?.pullRequest;
    if (!pullRequest) throw new Error(`GitHub returned no review details for pull request ${number}`);
    const next = connection(pullRequest.reviews);
    reviews.push(...(next.nodes || []));
    pageInfo = next.pageInfo || {};
  }
  const submitted = reviews.filter((review) => review?.submittedAt && review.state !== 'PENDING');
  if (submitted.length === 0) return null;
  submitted.sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt));
  pr.myReviewDate = toUtcIso(submitted[0].submittedAt);
  pr.myReviewStates = submitted.map((review) => review.state);
  pr.detailVersion = DETAIL_VERSION;
  delete pr._reviews;
  return pr;
}

export async function collectGitHub(config, {
  fetchImpl,
  token,
  now,
  period = config.period,
  botReviewers = config.botReviewers,
  aiCoauthorPattern = config.aiCoauthorPattern,
  endpoint = 'https://api.github.com/graphql',
  onProgress,
}) {
  if (!config?.username) throw new TypeError('config.github.username is required');
  if (typeof aiCoauthorPattern !== 'string') throw new TypeError('config.aiCoauthorPattern must be a string');
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  const since = parseSince(period?.since);
  if (since.getTime() > now.getTime()) return { prs: [], reviewed_prs: [], reviewed_prs_scope: 'all_states' };
  if (!token) throw new Error('GitHub token is required in GITHUB_TOKEN or GH_TOKEN');

  const search = {
    fetchImpl, endpoint, token, username: config.username,
    scope: config.organization ? `org:${config.organization}` : '',
    start: period.since, end: now.toISOString().slice(0, 10), onProgress,
  };
  const [authoredNodes, reviewedNodes] = await Promise.all([
    searchWindow({ ...search, reviewed: false }),
    searchWindow({ ...search, reviewed: true }),
  ]);

  const authoredRecords = dedupeByUrl(authoredNodes.map(toRecord))
    .filter((record) => record.mergedAt && record.mergedAt >= since.toISOString());
  const reviewCandidates = dedupeByUrl(reviewedNodes.map((item) => {
    const record = toRecord(item);
    record.mergedBy = login(item.mergedBy) || null;
    record._reviews = item.reviews || {};
    return record;
  })).filter((record) => record.author.toLowerCase() !== config.username.toLowerCase());
  const reviewedRecords = [];
  const reportReviewed = itemProgress(onProgress, '[GitHub] Processing reviewed PRs', reviewCandidates.length);
  for (const [index, candidate] of reviewCandidates.entries()) {
    const reviewed = await detailsForReviewed(candidate, { fetchImpl, endpoint, token, username: config.username });
    if (reviewed && reviewed.myReviewDate >= since.toISOString()) reviewedRecords.push(reviewed);
    reportReviewed(index + 1);
  }

  const configuredBots = new Set((botReviewers || []).map((bot) => bot.toLowerCase()));
  const detailedAuthored = [];
  const reportAuthored = itemProgress(onProgress, '[GitHub] Fetching authored PR details', authoredRecords.length);
  for (const [index, record] of authoredRecords.entries()) {
    detailedAuthored.push(await detailAuthored(record, {
      fetchImpl,
      endpoint,
      token,
      aiPattern: aiCoauthorPattern,
      configuredBots,
    }));
    reportAuthored(index + 1);
  }

  detailedAuthored.sort((a, b) => String(a.mergedAt || a.createdAt).localeCompare(String(b.mergedAt || b.createdAt)));
  reviewedRecords.sort((a, b) => String(a.myReviewDate || a.createdAt).localeCompare(String(b.myReviewDate || b.createdAt)));
  return {
    prs: detailedAuthored,
    reviewed_prs: reviewedRecords,
    reviewed_prs_scope: 'all_states',
  };
}
