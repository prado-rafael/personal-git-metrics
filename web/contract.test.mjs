import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARTS,
  expectedHeatmapLabels,
  formatReviewScope,
  formatTooltipValue,
  hasChartValues,
  validateDashboard,
} from './contract.mjs';
import { SECTIONS } from './presentation.mjs';

const LINE_LABELS = new Set([
  'Rolling average', 'Active days', 'P90', 'Revert rate', 'Distinct tickets',
  'AI-assisted rate', 'Rolling ratio', 'Deleted / added', 'Median', 'P90',
]);
const STACKED = new Set(['size-mix', 'repo-mix', 'work-mix', 'ai-coauthors', 'merge-ownership', 'outside-hours']);

function syntheticDashboard() {
  const heatmap = expectedHeatmapLabels();
  const charts = CHARTS.map((meta) => {
    const labels = meta.kind === 'heatmap' ? heatmap.weekdays : meta.kind === 'people'
      ? ['reviewer-example'] : meta.kind === 'weekly' ? ['2026-01-05'] : ['2026-01'];
    let seriesLabels = {
      'size-mix': ['XS', 'S'],
      'repo-mix': ['example/repo', 'Other repos'],
      'ai-coauthors': ['Example Model', 'no AI trailer', 'AI-assisted rate'],
    }[meta.id];
    if (!seriesLabels) seriesLabels = {
      merged: ['Merged', 'Rolling average'],
      reviewed: ['Reviewed', 'Rolling average'],
      'active-days': ['PRs per active day', 'Active days'],
      size: ['Median', 'P90'],
      'open-to-merge': ['Median', 'P90'],
      'lead-time': ['Median', 'P90'],
      'coding-time': ['Median', 'P90'],
      'first-review': ['Median', 'P90'],
      'first-approval': ['Median', 'P90'],
      'approval-to-merge': ['Median', 'P90'],
      rework: ['Rework rate'],
      reverts: ['Reverts', 'Revert rate'],
      'self-merge': ['Self-merge rate'],
      'work-mix': ['feature', 'fix', 'refactor', 'perf', 'chore', 'other'],
      traceability: ['Traced', 'Distinct tickets'],
      'review-ratio': ['Reviews per authored PR', 'Rolling ratio'],
      authors: ['Distinct authors'],
      'merge-ownership': ['mine, merged by me', 'mine, merged by others', "others' (reviewed by me), merged by me"],
      'top-reviewers': ['PRs'],
      'top-authors': ['PRs'],
      'review-response': ['Median', 'P90'],
      wip: ['Open PRs', 'Rolling average'],
      'merge-heatmap': heatmap.hours,
      'outside-hours': ['After hours', 'Weekend'],
      repos: ['Repositories'],
      'line-churn': ['Added', 'Deleted', 'Deleted / added'],
    }[meta.id];
    return {
      id: meta.id,
      kind: meta.kind,
      labels,
      ...(STACKED.has(meta.id) ? { stacked: true } : {}),
      series: seriesLabels.map((label) => ({
        label,
        values: Array(labels.length).fill(meta.id === 'first-review' ? null : 0),
        type: meta.id === 'merge-heatmap' ? 'bar' : LINE_LABELS.has(label) ? 'line' : 'bar',
        ...(['Active days', 'Revert rate', 'Distinct tickets', 'AI-assisted rate', 'Deleted / added'].includes(label) ? { axis: 'y2' } : {}),
      })),
    };
  });
  return {
    version: 1,
    context: { author: 'synthetic-user', timeZone: 'UTC', businessHours: [9, 17], reviewScope: 'all_states', gitlabIncluded: false, milestones: [] },
    charts,
    audit: { weekly: {}, monthly: {}, totals: { peakDay: null, peakMerges: 0 } },
  };
}

test('the presentation groups preserve all 29 dashboard panels in order', () => {
  assert.deepEqual(SECTIONS.flatMap(section => section.charts), CHARTS.map(chart => chart.id));
});

test('validates all 29 dashboard panels against the chart contract', () => {
  const payload = syntheticDashboard();
  assert.equal(payload.charts.length, 29);
  assert.equal(validateDashboard(payload), payload);
});

test('rejects a time series whose values do not align with its labels', () => {
  const payload = syntheticDashboard();
  payload.charts.find((chart) => chart.id === 'merged').series[0].values = [];
  assert.throws(() => validateDashboard(payload), /must align with its labels/);
});

test('rejects an incomplete non-empty dashboard and incorrect heatmap order', () => {
  const missingPanel = syntheticDashboard();
  missingPanel.charts.pop();
  assert.throws(() => validateDashboard(missingPanel), /missing chart panels/);

  const wrongHeatmap = syntheticDashboard();
  wrongHeatmap.charts.find((chart) => chart.id === 'merge-heatmap').labels.reverse();
  assert.throws(() => validateDashboard(wrongHeatmap), /heatmap labels/);
});

test('keeps missing values distinct from measured zero', () => {
  assert.equal(hasChartValues({ labels: ['2026-01'], series: [{ values: [null] }] }), false);
  assert.equal(hasChartValues({ labels: ['2026-01'], series: [{ values: [0] }] }), true);
});

test('formats tooltip values to two decimal places and preserves units', () => {
  assert.equal(formatTooltipValue(12.345678, '%'), '12.35%');
  assert.equal(formatTooltipValue(-5, 'lines'), '-5.00 lines');
  assert.equal(formatTooltipValue(0, 'ratio'), '0.00×');
  assert.equal(formatTooltipValue(null, 'hours'), 'No data');
});

test('describes the review scope without changing an unknown contract value', () => {
  assert.equal(formatReviewScope('all_states'), 'All PR states');
  assert.equal(formatReviewScope('merged_only'), 'Merged PRs only');
  assert.equal(formatReviewScope('custom-scope'), 'custom-scope');
});
