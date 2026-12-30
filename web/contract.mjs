export const CHARTS = Object.freeze([
  { id: 'merged', kind: 'weekly', title: 'Merged PRs and MRs per week', description: 'Merged work per week with a rolling average.', y: 'Merged PRs / MRs', unit: 'PRs / MRs', seriesUnits: { 'Merged': 'PRs / MRs', 'Rolling average': 'PRs / MRs' } },
  { id: 'reviewed', kind: 'weekly', title: 'PRs reviewed for others', description: 'GitHub pull requests reviewed with a rolling average.', y: 'Reviewed PRs', unit: 'PRs', seriesUnits: { 'Reviewed': 'PRs', 'Rolling average': 'PRs' } },
  { id: 'active-days', kind: 'monthly', title: 'PRs per active day', description: 'Monthly merged pull requests per active day; the line uses the right-hand scale.', y: 'PRs / active day', y2: 'Active days', unit: 'PRs / active day', seriesUnits: { 'PRs per active day': 'PRs / active day', 'Active days': 'active days' } },
  { id: 'size', kind: 'weekly', title: 'PR size', description: 'Median and 90th-percentile lines changed per merged pull request.', y: 'Changed lines', unit: 'lines', seriesUnits: { 'Median': 'lines', 'P90': 'lines' } },
  { id: 'size-mix', kind: 'monthly', title: 'PR size mix', description: 'Share of merged pull requests in each configured size bucket.', y: 'Share of merged PRs', unit: '%', seriesUnits: {} },
  { id: 'repo-mix', kind: 'monthly', title: 'Merges by repository', description: 'Monthly share of merged pull requests by repository; smaller repositories may be grouped as Other repos.', y: 'Share of merges', unit: '%', seriesUnits: {} },
  { id: 'open-to-merge', kind: 'weekly', title: 'Open to merge time', description: 'Elapsed time from pull request creation to merge.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'lead-time', kind: 'weekly', title: 'Lead time', description: 'Elapsed time from first commit to merge.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'coding-time', kind: 'weekly', title: 'Coding time', description: 'Elapsed time from first commit to pull request opening.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'first-review', kind: 'weekly', title: 'Time to first review', description: 'Elapsed time from pull request opening to the first human review; bots are excluded.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'first-approval', kind: 'weekly', title: 'Time to first approval', description: 'Elapsed time from pull request opening to the first approval.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'approval-to-merge', kind: 'weekly', title: 'Approval to merge time', description: 'Elapsed time from first approval to merge.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'rework', kind: 'weekly', title: 'Rework rate', description: 'Share of eligible pull requests with changes requested.', y: 'Share of eligible PRs', unit: '%', seriesUnits: { 'Rework rate': '%' } },
  { id: 'reverts', kind: 'monthly', title: 'Reverts', description: 'Merged pull requests whose title contains “revert”; the line is their share of monthly merges.', y: 'Reverted PRs', y2: 'Share of monthly merges', unit: 'PRs', seriesUnits: { 'Reverts': 'PRs', 'Revert rate': '%' } },
  { id: 'self-merge', kind: 'weekly', title: 'Self-merge rate', description: 'Share of pull requests merged without human review.', y: 'Share of PRs', unit: '%', seriesUnits: { 'Self-merge rate': '%' } },
  { id: 'work-mix', kind: 'monthly', title: 'Work type mix', description: 'Monthly share of merged pull requests by title-prefix classification.', y: 'Share of merged PRs', unit: '%', seriesUnits: {} },
  { id: 'traceability', kind: 'monthly', title: 'Jira traceability', description: 'Share of merged pull requests with a matching ticket; the line shows distinct tickets.', y: 'Share of merged PRs', y2: 'Distinct tickets', unit: '%', seriesUnits: { 'Traced': '%', 'Distinct tickets': 'tickets' } },
  { id: 'ai-coauthors', kind: 'monthly', title: 'AI co-authors', description: 'Monthly co-author trailer counts by detected model and PRs without an AI trailer; the line is the AI-assisted rate.', y: 'Pull requests', y2: 'AI-assisted share', unit: 'PRs', seriesUnits: { 'no AI trailer': 'PRs', 'AI-assisted rate': '%' } },
  { id: 'review-ratio', kind: 'weekly', title: 'Reviews per PR authored', description: 'GitHub reviews given divided by authored pull requests, with a rolling ratio and a 1:1 reference.', y: 'Reviews / authored PR', unit: 'reviews / PR', seriesUnits: { 'Reviews per authored PR': 'reviews / PR', 'Rolling ratio': 'reviews / PR' } },
  { id: 'authors', kind: 'monthly', title: 'Distinct authors reviewed', description: 'Number of distinct authors whose pull requests were reviewed each month.', y: 'Distinct authors', unit: 'people', seriesUnits: { 'Distinct authors': 'people' } },
  { id: 'merge-ownership', kind: 'monthly', title: 'Merge ownership', description: 'Monthly merged pull request counts grouped by whose work it was and who clicked merge.', y: 'Merged PRs', unit: 'PRs', seriesUnits: {} },
  { id: 'top-reviewers', kind: 'people', title: 'Top reviewers of my PRs', description: 'People who reviewed the configured author’s pull requests; bots are excluded.', y: 'Pull requests reviewed', unit: 'PRs', seriesUnits: { 'PRs': 'PRs' } },
  { id: 'top-authors', kind: 'people', title: 'Authors I review most', description: 'Authors of the pull requests reviewed by the configured user.', y: 'PRs reviewed', unit: 'PRs', seriesUnits: { 'PRs': 'PRs' } },
  { id: 'review-response', kind: 'weekly', title: 'My review response time', description: 'Elapsed time from another author’s PR opening to the configured user’s first submitted review, grouped by review week.', y: 'Elapsed hours', unit: 'hours', seriesUnits: { 'Median': 'hours', 'P90': 'hours' } },
  { id: 'wip', kind: 'weekly', title: 'Work in progress', description: 'Open pull requests at each week boundary with a rolling average.', y: 'Open PRs', unit: 'PRs', seriesUnits: { 'Open PRs': 'PRs', 'Rolling average': 'PRs' } },
  { id: 'merge-heatmap', kind: 'heatmap', title: 'Merge time heatmap', description: 'Merged pull requests by local hour and weekday. The supplied timezone defines the local clock.', y: 'Merged PRs', unit: 'PRs', seriesUnits: {} },
  { id: 'outside-hours', kind: 'monthly', title: 'Outside business hours', description: 'Monthly share of merges made on weekdays outside configured business hours and on weekends.', y: 'Share of monthly merges', unit: '%', seriesUnits: { 'After hours': '%', 'Weekend': '%' } },
  { id: 'repos', kind: 'weekly', title: 'Repositories contributed to', description: 'Number of repositories with contribution activity each week.', y: 'Repositories', unit: 'repositories', seriesUnits: { 'Repositories': 'repositories' } },
  { id: 'line-churn', kind: 'monthly', title: 'Lines added and deleted', description: 'Monthly additions and deletions (deletions are plotted below zero); the line is deleted divided by added lines.', y: 'Lines changed', y2: 'Deleted / added ratio', unit: 'lines', seriesUnits: { 'Added': 'lines', 'Deleted': 'lines', 'Deleted / added': 'ratio' } },
]);

const CHART_BY_ID = new Map(CHARTS.map((chart) => [chart.id, chart]));
const STACKED_CHARTS = new Set(['size-mix', 'repo-mix', 'work-mix', 'ai-coauthors', 'merge-ownership', 'outside-hours']);
const FIXED_SERIES_LABELS = new Map([
  ['merged', ['Merged', 'Rolling average']],
  ['reviewed', ['Reviewed', 'Rolling average']],
  ['active-days', ['PRs per active day', 'Active days']],
  ['size', ['Median', 'P90']],
  ['open-to-merge', ['Median', 'P90']],
  ['lead-time', ['Median', 'P90']],
  ['coding-time', ['Median', 'P90']],
  ['first-review', ['Median', 'P90']],
  ['first-approval', ['Median', 'P90']],
  ['approval-to-merge', ['Median', 'P90']],
  ['rework', ['Rework rate']],
  ['reverts', ['Reverts', 'Revert rate']],
  ['self-merge', ['Self-merge rate']],
  ['work-mix', ['feature', 'fix', 'refactor', 'perf', 'chore', 'other']],
  ['traceability', ['Traced', 'Distinct tickets']],
  ['review-ratio', ['Reviews per authored PR', 'Rolling ratio']],
  ['authors', ['Distinct authors']],
  ['merge-ownership', [
    'mine, merged by me',
    'mine, merged by others',
    "others' (reviewed by me), merged by me",
  ]],
  ['top-reviewers', ['PRs']],
  ['top-authors', ['PRs']],
  ['review-response', ['Median', 'P90']],
  ['wip', ['Open PRs', 'Rolling average']],
  ['outside-hours', ['After hours', 'Weekend']],
  ['repos', ['Repositories']],
  ['line-churn', ['Added', 'Deleted', 'Deleted / added']],
]);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS_DESCENDING = Array.from({ length: 24 }, (_, index) => `${23 - index}:00`);

export function validateDashboard(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('Dashboard JSON must be an object.');
  }
  if (payload.version !== 1) throw new TypeError('Unsupported dashboard contract version.');
  if (!payload.context || typeof payload.context !== 'object' || Array.isArray(payload.context)) {
    throw new TypeError('Dashboard context is missing.');
  }
  if (!Array.isArray(payload.charts)) throw new TypeError('Dashboard charts must be an array.');
  if (!payload.audit || typeof payload.audit !== 'object' || Array.isArray(payload.audit)) {
    throw new TypeError('Dashboard audit summary is missing.');
  }

  const ids = new Set();
  for (const chart of payload.charts) {
    if (!chart || typeof chart !== 'object' || Array.isArray(chart)) throw new TypeError('Chart entries must be objects.');
    const meta = CHART_BY_ID.get(chart.id);
    if (!meta) throw new TypeError(`Unknown dashboard chart: ${String(chart.id)}.`);
    if (ids.has(chart.id)) throw new TypeError(`Duplicate dashboard chart: ${chart.id}.`);
    ids.add(chart.id);
    if (chart.kind !== meta.kind) throw new TypeError(`Chart ${chart.id} has the wrong kind.`);
    if (!Array.isArray(chart.labels) || !Array.isArray(chart.series)) throw new TypeError(`Chart ${chart.id} needs labels and series arrays.`);
    if (chart.stacked !== undefined && typeof chart.stacked !== 'boolean') throw new TypeError(`Chart ${chart.id} has an invalid stacked flag.`);
    if (STACKED_CHARTS.has(chart.id) && chart.series.filter((series) => series?.type === 'bar').length > 1 && chart.stacked !== true) {
      throw new TypeError(`Chart ${chart.id} must declare stacked bars.`);
    }
    if (chart.labels.some((label) => typeof label !== 'string')) throw new TypeError(`Chart ${chart.id} has a non-string label.`);
    const fixedLabels = FIXED_SERIES_LABELS.get(chart.id);
    if (fixedLabels && (chart.series.length !== fixedLabels.length || chart.series.some((series, index) => series?.label !== fixedLabels[index]))) {
      throw new TypeError(`Chart ${chart.id} has unexpected series labels or order.`);
    }
    if (chart.id === 'ai-coauthors' && chart.series.length > 0) {
      const aiLabels = chart.series.map((series) => series?.label);
      if (aiLabels.length < 2 || aiLabels.at(-2) !== 'no AI trailer' || aiLabels.at(-1) !== 'AI-assisted rate') {
        throw new TypeError('Chart ai-coauthors must end with no AI trailer and AI-assisted rate.');
      }
    }
    if (chart.id === 'merge-heatmap') {
      const expected = expectedHeatmapLabels();
      if (chart.labels.length !== expected.weekdays.length || chart.labels.some((label, index) => label !== expected.weekdays[index])) {
        throw new TypeError('Merge heatmap labels must be Mon through Sun.');
      }
      if (chart.series.length !== expected.hours.length || chart.series.some((series, index) => series?.label !== expected.hours[index])) {
        throw new TypeError('Merge heatmap hour series must descend from 23:00 through 0:00.');
      }
    }
    for (const series of chart.series) {
      if (!series || typeof series !== 'object' || Array.isArray(series) || typeof series.label !== 'string' || series.label.length === 0) {
        throw new TypeError(`Chart ${chart.id} has an invalid series.`);
      }
      if (!['bar', 'line'].includes(series.type) || (series.axis !== undefined && series.axis !== 'y2')) {
        throw new TypeError(`Chart ${chart.id} series ${series.label} has an unsupported type or axis.`);
      }
      if (!Array.isArray(series.values) || series.values.length !== chart.labels.length) {
        throw new TypeError(`Chart ${chart.id} series ${series.label} must align with its labels.`);
      }
      if (series.values.some((value) => value !== null && (typeof value !== 'number' || !Number.isFinite(value)))) {
        throw new TypeError(`Chart ${chart.id} series ${series.label} contains a non-finite value.`);
      }
    }
  }

  if (payload.charts.length > 0) {
    const missing = CHARTS.filter((chart) => !ids.has(chart.id)).map((chart) => chart.id);
    if (missing.length) throw new TypeError(`Dashboard is missing chart panels: ${missing.join(', ')}.`);
  }
  return payload;
}

export function formatTooltipValue(value, unit = '') {
  if (value === null || value === undefined) return 'No data';
  const number = value.toFixed(2);
  if (unit === '%') return `${number}%`;
  if (unit === 'ratio') return `${number}×`;
  return unit ? `${number} ${unit}` : number;
}

export function seriesUnit(meta, series) {
  return Object.hasOwn(meta.seriesUnits, series.label) ? meta.seriesUnits[series.label] : meta.unit;
}

export function formatReviewScope(scope) {
  if (scope === 'all_states') return 'All PR states';
  if (scope === 'merged_only' || scope === 'merged') return 'Merged PRs only';
  return typeof scope === 'string' && scope.length ? scope : 'Unavailable';
}

export function hasChartValues(chart) {
  return chart.labels.length > 0 && chart.series.some((series) => series.values.some((value) => value !== null));
}

export function chartMetadata(id) {
  return CHART_BY_ID.get(id);
}

export function isStackedChart(chart) {
  return chart.stacked === true;
}

export function expectedHeatmapLabels() {
  return { weekdays: [...WEEKDAYS], hours: [...HOURS_DESCENDING] };
}
