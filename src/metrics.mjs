/**
 * Pure dashboard aggregation for normalized GitHub and GitLab snapshots.
 * Buckets for throughput use UTC, while merge-day/time classifications use the
 * configured timezone. Empty observations stay null except where the legacy
 * plots explicitly showed zero (counts and stacked shares).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const WORK_TYPES = ['feature', 'fix', 'refactor', 'perf', 'chore', 'other'];
const OWNERSHIP_LABELS = [
  'mine, merged by me',
  'mine, merged by others',
  "others' (reviewed by me), merged by me",
];
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const REVERT_PATTERN = /\brevert(?:s|ed|ing)?\b/i;
const PREFIX_LABELS = new Map([
  ['feat', 'feature'], ['feature', 'feature'], ['fix', 'fix'], ['bug', 'fix'],
  ['bugfix', 'fix'], ['hotfix', 'fix'], ['chore', 'chore'], ['refactor', 'refactor'],
  ['docs', 'docs'], ['doc', 'docs'], ['test', 'test'], ['tests', 'test'], ['ci', 'ci'],
  ['build', 'build'], ['perf', 'perf'], ['style', 'style'], ['revert', 'revert'],
]);

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function monthKey(date) {
  return date.toISOString().slice(0, 7);
}

function weekStart(date) {
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const mondayOffset = (new Date(start).getUTCDay() + 6) % 7;
  return new Date(start - mondayOffset * DAY_MS);
}

function dateRange(first, last, step) {
  const result = [];
  for (let cursor = first; cursor <= last; cursor = new Date(cursor.getTime() + step)) {
    result.push(cursor);
  }
  return result;
}

function nextMonth(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

function hoursBetween(start, end) {
  if (!start || !end) return null;
  const hours = (end.getTime() - start.getTime()) / 3_600_000;
  return hours >= 0 ? hours : null;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function p90(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(0.9 * sorted.length) - 1))];
}

function percent(numerator, denominator) {
  return denominator ? (numerator / denominator) * 100 : null;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function localDateFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  });
}

function isoLocalParts(date, formatter) {
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  const weekday = WEEKDAY_LABELS.indexOf(parts.weekday);
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    weekday,
    hour: Number(parts.hour),
  };
}

function classifyWork(title) {
  const prefix = String(title ?? '').trim().toLowerCase().split(':', 1)[0].split('(', 1)[0]
    .split('/', 1)[0].trim().replace(/^\[+/, '').replace(/\]+$/, '').trim();
  return PREFIX_LABELS.get(prefix) ?? 'other';
}

function jiraKeys(title, pattern) {
  if (!pattern) return [];
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const regex = new RegExp(pattern.source, flags);
  return [...new Set([...String(title ?? '').matchAll(regex)].map((match) => match[0].toUpperCase()))];
}

function sizeBucket(size, buckets) {
  for (const [label, limit] of buckets) {
    if (limit === null || size < limit) return label;
  }
  return buckets.at(-1)?.[0] ?? 'other';
}

function normalizeModel(name) {
  let normalized = String(name ?? '');
  while (true) {
    const stripped = normalized.replace(/\s*(?:\([^)]*\)|\[[^\]]*\])\s*$/, '').trim();
    if (stripped === normalized) break;
    normalized = stripped;
  }
  const match = normalized.match(/claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i);
  if (match) {
    return `Claude ${match[1][0].toUpperCase()}${match[1].slice(1)} ${match[2]}${match[3] ? `.${match[3]}` : ''}`;
  }
  return normalized || 'unknown';
}

function aiModels(counts, pattern) {
  const modelCounts = new Map();
  if (!counts || typeof counts !== 'object') return modelCounts;
  for (const [name, rawCount] of Object.entries(counts)) {
    if (!pattern.test(name)) continue;
    const count = Number(rawCount) || 0;
    const model = normalizeModel(name);
    modelCounts.set(model, (modelCounts.get(model) ?? 0) + count);
  }
  return modelCounts;
}

function rollingAverage(values, window) {
  return values.map((_, index) => index < window - 1
    ? null
    : sum(values.slice(index - window + 1, index + 1)) / window);
}

function weeklyValues(byWeek, weeks, calculate) {
  return weeks.map((week) => calculate(byWeek.get(week) ?? []));
}

function addCount(map, key, amount = 1) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function monthlyCounterValues(counters, months, label) {
  return months.map((month) => counters.get(month)?.get(label) ?? 0);
}

function makeSeries(label, values, type = 'bar', axis) {
  return { label, values, type, ...(axis ? { axis } : {}) };
}

function buildContext(github, gitlab, config) {
  const hasGitlab = Boolean(config.gitlab?.enabled && (gitlab?.prs?.length ?? 0) > 0);
  return {
    author: config.github.username,
    timeZone: config.timeZone,
    businessHours: [...config.businessHours],
    reviewScope: github.reviewed_prs_scope === 'all_states' ? 'all_states' : 'merged_only',
    gitlabIncluded: hasGitlab,
    milestones: (config.milestones ?? []).map((milestone) => ({ ...milestone })),
  };
}

/** Build all 29 dashboard panels and aggregate audit totals. */
export function buildDashboard({ github = {}, gitlab = {} } = {}, config) {
  const context = buildContext(github, gitlab, config);
  const sourcePrs = [
    ...(github.prs ?? []),
    ...(config.gitlab?.enabled ? (gitlab?.prs ?? []) : []),
  ];
  const formatter = localDateFormatter(config.timeZone);
  const aiPattern = new RegExp(config.aiCoauthorPattern, 'i');
  const ticketPattern = config.jiraKeyPattern ? new RegExp(config.jiraKeyPattern, 'i') : null;
  const records = [];
  for (const pr of sourcePrs) {
    const merged = parseDate(pr.mergedAt);
    if (!merged) continue;
    const created = parseDate(pr.createdAt);
    const firstCommit = parseDate(pr.firstCommitDate);
    const firstReview = parseDate(pr.firstReviewDate);
    const firstApproval = parseDate(pr.firstApprovalDate);
    const platform = pr.platform ?? 'github';
    const additions = Number(pr.additions ?? 0);
    const deletions = Number(pr.deletions ?? 0);
    const author = pr.author ?? '';
    const mergedBy = pr.mergedBy ?? null;
    const mergedBySelf = mergedBy && author ? mergedBy === author : null;
    const coAuthorCountsPresent = own(pr, 'coAuthorCommitCounts');
    const hasAgentSignature = pr.hasAgentSignature === true;
    const modelCounts = aiModels(pr.coAuthorCommitCounts, aiPattern);
    let primaryModel = null;
    let primaryCount = -Infinity;
    for (const [model, count] of modelCounts) {
      if (primaryModel === null || count > primaryCount) {
        primaryModel = model;
        primaryCount = count;
      }
    }
    const local = isoLocalParts(merged, formatter);
    records.push({
      platform,
      author,
      repo: pr.repo ?? '',
      title: pr.title ?? '',
      merged,
      created,
      week: dateKey(weekStart(merged)),
      month: monthKey(merged),
      localDay: local.day,
      localWeekday: local.weekday,
      localHour: local.hour,
      additions,
      deletions,
      size: additions + deletions,
      sizeBucket: sizeBucket(additions + deletions, config.sizeBuckets),
      workType: classifyWork(pr.title),
      jira: jiraKeys(pr.title, ticketPattern),
      isRevert: REVERT_PATTERN.test(pr.title ?? ''),
      hadChangesRequested: own(pr, 'hadChangesRequested') ? pr.hadChangesRequested : false,
      selfMerged: own(pr, 'selfMerged') ? pr.selfMerged : false,
      mergedBy,
      mergedBySelf,
      reviewers: Array.isArray(pr.reviewers) ? pr.reviewers : [],
      aiKnown: coAuthorCountsPresent || hasAgentSignature,
      aiPrimary: primaryModel ?? (hasAgentSignature ? 'Agent (model not specified)' : null),
      openToMerge: hoursBetween(created, merged),
      leadTime: hoursBetween(firstCommit, merged),
      codingTime: hoursBetween(firstCommit, created),
      firstReviewWait: hoursBetween(created, firstReview),
      firstApprovalWait: hoursBetween(created, firstApproval),
      approvalToMerge: hoursBetween(firstApproval, merged),
    });
  }
  records.sort((a, b) => a.merged - b.merged);

  const reviewRecords = [];
  for (const pr of github.reviewed_prs ?? []) {
    const reviewedAt = parseDate(pr.myReviewDate);
    if (!reviewedAt) continue;
    const created = parseDate(pr.createdAt);
    reviewRecords.push({
      author: pr.author ?? '',
      reviewedAt,
      week: dateKey(weekStart(reviewedAt)),
      month: monthKey(reviewedAt),
      responseTime: hoursBetween(created, reviewedAt),
      mergedBy: pr.mergedBy ?? null,
    });
  }
  reviewRecords.sort((a, b) => a.reviewedAt - b.reviewedAt);

  const activityBounds = [records[0]?.merged, records.at(-1)?.merged,
    reviewRecords[0]?.reviewedAt, reviewRecords.at(-1)?.reviewedAt].filter(Boolean).sort((a, b) => a - b);
  context.coverage = activityBounds.length > 0
    ? { from: dateKey(activityBounds[0]), to: dateKey(activityBounds.at(-1)) }
    : null;

  const audit = {
    weekly: { githubAuthored: [], reworkEligible: [], selfMergeEligible: [] },
    monthly: { merges: [], aiKnown: [], additions: [] },
    totals: {
      githubMerged: records.filter((record) => record.platform === 'github').length,
      gitlabMerged: records.filter((record) => record.platform === 'gitlab').length,
      reviewed: reviewRecords.length,
      repositories: new Set(records.map(record => record.repo)).size,
      peakDay: null,
      peakMerges: 0,
    },
  };
  if (records.length === 0) {
    return { version: 1, context, charts: [], audit };
  }

  const allWeeks = [...new Set([...records.map((record) => record.week), ...reviewRecords.map((record) => record.week)])].sort();
  const weeks = dateRange(new Date(`${allWeeks[0]}T00:00:00.000Z`), new Date(`${allWeeks.at(-1)}T00:00:00.000Z`), WEEK_MS)
    .map(dateKey);
  const allMonths = [...new Set([...records.map((record) => record.month), ...reviewRecords.map((record) => record.month)])].sort();
  const firstMonth = new Date(`${allMonths[0]}-01T00:00:00.000Z`);
  const lastMonth = new Date(`${allMonths.at(-1)}-01T00:00:00.000Z`);
  const months = [];
  for (let cursor = firstMonth; cursor <= lastMonth; cursor = nextMonth(cursor)) months.push(monthKey(cursor));

  const authoredByWeek = new Map();
  const githubByWeek = new Map();
  const sizesByWeek = new Map();
  const metricByWeek = Object.fromEntries([
    'openToMerge', 'leadTime', 'codingTime', 'firstReviewWait', 'firstApprovalWait', 'approvalToMerge',
  ].map((key) => [key, new Map()]));
  const reworkByWeek = new Map();
  const selfMergeByWeek = new Map();
  const reposByWeek = new Map();
  const reviewedByWeek = new Map();
  const responseByWeek = new Map();

  for (const record of records) {
    addCount(authoredByWeek, record.week);
    if (record.platform === 'github') addCount(githubByWeek, record.week);
    const sizeValues = sizesByWeek.get(record.week) ?? [];
    sizeValues.push(record.size);
    sizesByWeek.set(record.week, sizeValues);
    const repos = reposByWeek.get(record.week) ?? new Set();
    repos.add(record.repo);
    reposByWeek.set(record.week, repos);
    for (const [key, byWeek] of Object.entries(metricByWeek)) {
      if (record[key] === null) continue;
      const values = byWeek.get(record.week) ?? [];
      values.push(record[key]);
      byWeek.set(record.week, values);
    }
    if (record.hadChangesRequested !== null) {
      const current = reworkByWeek.get(record.week) ?? { eligible: 0, changed: 0 };
      current.eligible += 1;
      if (record.hadChangesRequested) current.changed += 1;
      reworkByWeek.set(record.week, current);
    }
    if (record.selfMerged !== null) {
      const current = selfMergeByWeek.get(record.week) ?? { eligible: 0, self: 0 };
      current.eligible += 1;
      if (record.selfMerged) current.self += 1;
      selfMergeByWeek.set(record.week, current);
    }
  }
  for (const review of reviewRecords) {
    addCount(reviewedByWeek, review.week);
    if (review.responseTime !== null) {
      const values = responseByWeek.get(review.week) ?? [];
      values.push(review.responseTime);
      responseByWeek.set(review.week, values);
    }
  }

  const authoredCounts = weeks.map((week) => authoredByWeek.get(week) ?? 0);
  const githubAuthored = weeks.map((week) => githubByWeek.get(week) ?? 0);
  const reviewedCounts = weeks.map((week) => reviewedByWeek.get(week) ?? 0);
  const rollingWeeks = config.presentation.rollingWeeks;
  const mergedRolling = rollingAverage(authoredCounts, rollingWeeks);
  const reviewedRolling = rollingAverage(reviewedCounts, rollingWeeks);
  const medP90 = (key) => [
    weeklyValues(metricByWeek[key], weeks, median),
    weeklyValues(metricByWeek[key], weeks, p90),
  ];
  const [sizeMedian, sizeP90] = [weeklyValues(sizesByWeek, weeks, median), weeklyValues(sizesByWeek, weeks, p90)];
  const [openMedian, openP90] = medP90('openToMerge');
  const [leadMedian, leadP90] = medP90('leadTime');
  const [codingMedian, codingP90] = medP90('codingTime');
  const [reviewMedian, reviewP90] = medP90('firstReviewWait');
  const [approvalMedian, approvalP90] = medP90('firstApprovalWait');
  const [approvalMergeMedian, approvalMergeP90] = medP90('approvalToMerge');
  const reworkRates = weeks.map((week) => {
    const value = reworkByWeek.get(week);
    return value ? percent(value.changed, value.eligible) : null;
  });
  const selfMergeRates = weeks.map((week) => {
    const value = selfMergeByWeek.get(week);
    return value ? percent(value.self, value.eligible) : null;
  });
  const responseMedian = weeklyValues(responseByWeek, weeks, median);
  const responseP90 = weeklyValues(responseByWeek, weeks, p90);
  const repositories = weeks.map((week) => reposByWeek.get(week)?.size ?? 0);
  // Match the legacy snapshot calculation: open at a Monday boundary when
  // createdAt <= the following Monday and mergedAt >= the current Monday.
  const wip = weeks.map((week) => {
    const start = new Date(`${week}T00:00:00.000Z`).getTime();
    const end = start + WEEK_MS;
    return records.reduce((count, record) => count + Number(Boolean(record.created)
      && record.created.getTime() <= end && record.merged.getTime() >= start), 0);
  });
  // The numerator is reviews submitted; the denominator is GitHub-authored PRs only.
  const reviewRatio = weeks.map((week, index) => githubAuthored[index]
    ? reviewedCounts[index] / githubAuthored[index]
    : null);
  const rollingReviewRatio = weeks.map((_, index) => {
    if (index < rollingWeeks - 1) return null;
    const authored = sum(githubAuthored.slice(index - rollingWeeks + 1, index + 1));
    const reviewed = sum(reviewedCounts.slice(index - rollingWeeks + 1, index + 1));
    return authored ? reviewed / authored : null;
  });

  const monthlyMerges = new Map();
  const monthlyActiveDays = new Map();
  const monthlyBuckets = new Map();
  const monthlyTypes = new Map();
  const monthlyTickets = new Map();
  const monthlyTicketCounts = new Map();
  const monthlyReverts = new Map();
  const monthlyAdditions = new Map();
  const monthlyDeletions = new Map();
  const monthlyTimes = new Map();
  const monthlyAiKnown = new Map();
  const monthlyAiModels = new Map();
  const monthlyOwnership = new Map();
  const monthlyReviewAuthors = new Map();
  const dailyMerges = new Map();
  const repoTotals = new Map();
  const reviewers = new Map();
  for (const record of records) {
    const month = record.month;
    addCount(monthlyMerges, month);
    const activeDays = monthlyActiveDays.get(month) ?? new Set();
    activeDays.add(record.localDay);
    monthlyActiveDays.set(month, activeDays);
    const bucket = monthlyBuckets.get(month) ?? new Map();
    addCount(bucket, record.sizeBucket);
    monthlyBuckets.set(month, bucket);
    const type = monthlyTypes.get(month) ?? new Map();
    addCount(type, WORK_TYPES.includes(record.workType) ? record.workType : 'other');
    monthlyTypes.set(month, type);
    if (record.jira.length) {
      addCount(monthlyTicketCounts, month);
      const ticketSet = monthlyTickets.get(month) ?? new Set();
      for (const key of record.jira) ticketSet.add(key);
      monthlyTickets.set(month, ticketSet);
    }
    if (record.isRevert) addCount(monthlyReverts, month);
    addCount(monthlyAdditions, month, record.additions);
    addCount(monthlyDeletions, month, record.deletions);
    const localClass = record.localWeekday >= 5 ? 'weekend'
      : (record.localHour >= config.businessHours[0] && record.localHour < config.businessHours[1] ? 'business' : 'after_hours');
    const times = monthlyTimes.get(month) ?? new Map();
    addCount(times, localClass);
    monthlyTimes.set(month, times);
    if (record.aiKnown) {
      addCount(monthlyAiKnown, month);
      const modelCounts = monthlyAiModels.get(month) ?? new Map();
      addCount(modelCounts, record.aiPrimary ?? 'no AI trailer');
      monthlyAiModels.set(month, modelCounts);
    }
    if (record.mergedBySelf !== null) {
      const ownership = monthlyOwnership.get(month) ?? new Map();
      addCount(ownership, record.mergedBySelf ? OWNERSHIP_LABELS[0] : OWNERSHIP_LABELS[1]);
      monthlyOwnership.set(month, ownership);
    }
    addCount(dailyMerges, record.localDay);
    addCount(repoTotals, record.repo);
    for (const login of record.reviewers) addCount(reviewers, login);
  }
  for (const review of reviewRecords) {
    const authors = monthlyReviewAuthors.get(review.month) ?? new Set();
    authors.add(review.author);
    monthlyReviewAuthors.set(review.month, authors);
    if (review.mergedBy === config.github.username) {
      const ownership = monthlyOwnership.get(review.month) ?? new Map();
      addCount(ownership, OWNERSHIP_LABELS[2]);
      monthlyOwnership.set(review.month, ownership);
    }
  }

  const monthlyMergeCounts = months.map((month) => monthlyMerges.get(month) ?? 0);
  const activeDays = months.map((month) => monthlyActiveDays.get(month)?.size ?? 0);
  const prsPerActiveDay = months.map((month, index) => activeDays[index]
    ? monthlyMergeCounts[index] / activeDays[index]
    : 0);
  const monthlySizePercent = (label) => months.map((month) => {
    const count = monthlyBuckets.get(month)?.get(label) ?? 0;
    return monthlyMergeCounts[months.indexOf(month)] ? count / monthlyMergeCounts[months.indexOf(month)] * 100 : 0;
  });
  const totalRepoCount = repoTotals;
  const topRepos = [...totalRepoCount.keys()].sort((a, b) => (totalRepoCount.get(b) - totalRepoCount.get(a)) || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, config.presentation.topRepositories);
  const shortRepoLabels = new Map();
  const shortNameCounts = new Map();
  for (const repo of topRepos) {
    const short = repo.split('/').at(-1);
    shortRepoLabels.set(repo, short);
    addCount(shortNameCounts, short);
  }
  const repoSeriesLabels = topRepos.map((repo) => shortNameCounts.get(shortRepoLabels.get(repo)) === 1
    ? shortRepoLabels.get(repo) : repo);
  const hasOtherRepos = records.some((record) => !topRepos.includes(record.repo));
  if (hasOtherRepos) repoSeriesLabels.push('Other repos');
  const repoSeriesValues = topRepos.map((repo) => months.map((month) => {
    const count = records.reduce((total, record) => total + Number(record.month === month && record.repo === repo), 0);
    const total = monthlyMerges.get(month) ?? 0;
    return total ? count / total * 100 : 0;
  }));
  if (hasOtherRepos) {
    repoSeriesValues.push(months.map((month) => {
      const total = monthlyMerges.get(month) ?? 0;
      const count = records.reduce((value, record) => value + Number(record.month === month && !topRepos.includes(record.repo)), 0);
      return total ? count / total * 100 : 0;
    }));
  }
  const workTypeSeries = WORK_TYPES.map((type) => makeSeries(type, months.map((month) => {
    const total = monthlyMerges.get(month) ?? 0;
    return total ? (monthlyTypes.get(month)?.get(type) ?? 0) / total * 100 : 0;
  })));
  const jiraRate = months.map((month, index) => percent(monthlyTicketCounts.get(month) ?? 0, monthlyMergeCounts[index]) ?? 0);
  const distinctTickets = months.map((month) => monthlyTickets.get(month)?.size ?? 0);
  const revertCounts = months.map((month) => monthlyReverts.get(month) ?? 0);
  const revertRates = months.map((month, index) => percent(revertCounts[index], monthlyMergeCounts[index]));
  const afterHours = months.map((month, index) => percent(monthlyTimes.get(month)?.get('after_hours') ?? 0, monthlyMergeCounts[index]) ?? 0);
  const weekends = months.map((month, index) => percent(monthlyTimes.get(month)?.get('weekend') ?? 0, monthlyMergeCounts[index]) ?? 0);
  const added = months.map((month) => monthlyAdditions.get(month) ?? 0);
  const deleted = months.map((month) => -(monthlyDeletions.get(month) ?? 0));
  // This rate is deleted / added lines, so zero additions are unmeasurable.
  const deletedRatio = months.map((month, index) => added[index]
    ? (monthlyDeletions.get(month) ?? 0) / added[index]
    : null);
  const reviewedAuthorCounts = months.map((month) => monthlyReviewAuthors.get(month)?.size ?? 0);
  const aiKnown = months.map((month) => monthlyAiKnown.get(month) ?? 0);
  const aiRate = months.map((month, index) => {
    const known = aiKnown[index];
    if (!known) return null;
    const withoutTrailer = monthlyAiModels.get(month)?.get('no AI trailer') ?? 0;
    return ((known - withoutTrailer) / known) * 100;
  });
  const modelTotals = new Map();
  for (const month of months) {
    for (const [model, count] of monthlyAiModels.get(month) ?? []) {
      if (model !== 'no AI trailer') addCount(modelTotals, model, count);
    }
  }
  const modelOrder = [...modelTotals.keys()].sort((a, b) => (modelTotals.get(b) - modelTotals.get(a)) || 0);
  const aiModelSeries = modelOrder.map((model) => makeSeries(model, monthlyCounterValues(monthlyAiModels, months, model)));
  if (aiKnown.some((count) => count > 0)) {
    aiModelSeries.push(makeSeries('no AI trailer', monthlyCounterValues(monthlyAiModels, months, 'no AI trailer')));
    aiModelSeries.push(makeSeries('AI-assisted rate', aiRate, 'line', 'y2'));
  }
  const ownershipAvailable = [...monthlyOwnership.values()].some((counter) => counter.size > 0);
  const ownershipSeries = ownershipAvailable
    ? OWNERSHIP_LABELS.map((label) => makeSeries(label, monthlyCounterValues(monthlyOwnership, months, label)))
    : [];
  const peak = [...dailyMerges].reduce((best, entry) => entry[1] > best[1] ? entry : best, [null, 0]);
  audit.weekly.githubAuthored = githubAuthored;
  audit.weekly.reworkEligible = weeks.map((week) => reworkByWeek.get(week)?.eligible ?? 0);
  audit.weekly.selfMergeEligible = weeks.map((week) => selfMergeByWeek.get(week)?.eligible ?? 0);
  audit.monthly.merges = monthlyMergeCounts;
  audit.monthly.aiKnown = aiKnown;
  audit.monthly.additions = added;
  audit.totals.peakDay = peak[0];
  audit.totals.peakMerges = peak[1];

  const topPeople = (counts) => [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, config.presentation.topPeople);
  const reviewerTop = topPeople(reviewers);
  const authorCounts = new Map();
  for (const review of reviewRecords) if (review.author) addCount(authorCounts, review.author);
  const authorTop = topPeople(authorCounts);

  const charts = [
    { id: 'merged', kind: 'weekly', labels: weeks, series: [
      makeSeries('Merged', authoredCounts), makeSeries('Rolling average', mergedRolling, 'line'),
    ] },
    { id: 'reviewed', kind: 'weekly', labels: weeks, series: [
      makeSeries('Reviewed', reviewedCounts), makeSeries('Rolling average', reviewedRolling, 'line'),
    ] },
    { id: 'active-days', kind: 'monthly', labels: months, series: [
      makeSeries('PRs per active day', prsPerActiveDay), makeSeries('Active days', activeDays, 'line', 'y2'),
    ] },
    { id: 'size', kind: 'weekly', labels: weeks, series: [
      makeSeries('Median', sizeMedian, 'line'), makeSeries('P90', sizeP90, 'line'),
    ] },
    { id: 'size-mix', kind: 'monthly', labels: months, stacked: true, series: config.sizeBuckets.map(([label]) => makeSeries(label, monthlySizePercent(label))) },
    { id: 'repo-mix', kind: 'monthly', labels: months, stacked: true, series: repoSeriesLabels.map((label, index) => makeSeries(label, repoSeriesValues[index])) },
    { id: 'open-to-merge', kind: 'weekly', labels: weeks, series: [makeSeries('Median', openMedian, 'line'), makeSeries('P90', openP90, 'line')] },
    { id: 'lead-time', kind: 'weekly', labels: weeks, series: [makeSeries('Median', leadMedian, 'line'), makeSeries('P90', leadP90, 'line')] },
    { id: 'coding-time', kind: 'weekly', labels: weeks, series: [makeSeries('Median', codingMedian, 'line'), makeSeries('P90', codingP90, 'line')] },
    { id: 'first-review', kind: 'weekly', labels: weeks, series: [makeSeries('Median', reviewMedian, 'line'), makeSeries('P90', reviewP90, 'line')] },
    { id: 'first-approval', kind: 'weekly', labels: weeks, series: [makeSeries('Median', approvalMedian, 'line'), makeSeries('P90', approvalP90, 'line')] },
    { id: 'approval-to-merge', kind: 'weekly', labels: weeks, series: [makeSeries('Median', approvalMergeMedian, 'line'), makeSeries('P90', approvalMergeP90, 'line')] },
    { id: 'rework', kind: 'weekly', labels: weeks, series: [makeSeries('Rework rate', reworkRates)] },
    { id: 'reverts', kind: 'monthly', labels: months, series: [makeSeries('Reverts', revertCounts), makeSeries('Revert rate', revertRates, 'line', 'y2')] },
    { id: 'self-merge', kind: 'weekly', labels: weeks, series: [makeSeries('Self-merge rate', selfMergeRates)] },
    { id: 'work-mix', kind: 'monthly', labels: months, stacked: true, series: workTypeSeries },
    { id: 'traceability', kind: 'monthly', labels: months, series: [makeSeries('Traced', jiraRate), makeSeries('Distinct tickets', distinctTickets, 'line', 'y2')] },
    { id: 'ai-coauthors', kind: 'monthly', labels: months, ...(aiModelSeries.length ? { stacked: true } : {}), series: aiModelSeries, ...(!aiModelSeries.length ? { note: 'No commit-message coverage.' } : {}) },
    { id: 'review-ratio', kind: 'weekly', labels: weeks, series: [makeSeries('Reviews per authored PR', reviewRatio), makeSeries('Rolling ratio', rollingReviewRatio, 'line')] },
    { id: 'authors', kind: 'monthly', labels: months, series: [makeSeries('Distinct authors', reviewedAuthorCounts)] },
    { id: 'merge-ownership', kind: 'monthly', labels: months, ...(ownershipAvailable ? { stacked: true } : {}), series: ownershipSeries, ...(!ownershipAvailable ? { note: 'Ownership data unavailable.' } : {}) },
    { id: 'top-reviewers', kind: 'people', labels: reviewerTop.map(([name]) => name), series: [makeSeries('PRs', reviewerTop.map(([, count]) => count))] },
    { id: 'top-authors', kind: 'people', labels: authorTop.map(([name]) => name), series: [makeSeries('PRs', authorTop.map(([, count]) => count))] },
    { id: 'review-response', kind: 'weekly', labels: weeks, series: [makeSeries('Median', responseMedian, 'line'), makeSeries('P90', responseP90, 'line')], ...(!responseMedian.some((value) => value !== null) ? { note: 'No observed review timestamps.' } : {}) },
    { id: 'wip', kind: 'weekly', labels: weeks, series: [makeSeries('Open PRs', wip), makeSeries('Rolling average', rollingAverage(wip, rollingWeeks), 'line')] },
    { id: 'merge-heatmap', kind: 'heatmap', labels: WEEKDAY_LABELS, series: Array.from({ length: 24 }, (_, index) => {
      const hour = 23 - index;
      return makeSeries(`${hour}:00`, WEEKDAY_LABELS.map((_, weekday) => records.reduce((count, record) => count + Number(record.localHour === hour && record.localWeekday === weekday), 0)));
    }) },
    { id: 'outside-hours', kind: 'monthly', labels: months, stacked: true, series: [makeSeries('After hours', afterHours), makeSeries('Weekend', weekends)] },
    { id: 'repos', kind: 'weekly', labels: weeks, series: [makeSeries('Repositories', repositories)] },
    { id: 'line-churn', kind: 'monthly', labels: months, series: [makeSeries('Added', added), makeSeries('Deleted', deleted), makeSeries('Deleted / added', deletedRatio, 'line', 'y2')] },
  ];
  return { version: 1, context, charts, audit };
}
