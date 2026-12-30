import bb, { bar, category, grid, line, zoom } from 'billboard.js';
import 'billboard.js/dist/billboard.css';
import {
  chartMetadata,
  formatReviewScope,
  formatTooltipValue,
  hasChartValues,
  isStackedChart,
  seriesUnit,
  validateDashboard,
} from './contract.mjs';

import { SECTIONS, seriesColor } from './presentation.mjs';

const countFormat = new Intl.NumberFormat();
const tickFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const compactFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const coverageFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const weekTick = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthTick = new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const cadence = { weekly: 'Weekly', monthly: 'Monthly', people: 'All dates', heatmap: 'Local time' };
const chartTypes = { bar: bar(), line: line() };
category();
grid();

const seriesId = index => `series-${index}`;
const escapeHtml = value => String(value).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);

function element(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function scopeField(label, value) {
  const item = element('div', 'scope-item');
  item.append(element('dt', '', label), element('dd', '', value));
  return item;
}

function formatBusinessHours(hours) {
  if (!Array.isArray(hours) || hours.length !== 2) return 'Unavailable';
  const formatHour = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return `${String(value).padStart(2, '0')}:00`;
    return typeof value === 'string' ? value : 'Unavailable';
  };
  return `${formatHour(hours[0])}–${formatHour(hours[1])}`;
}

function overviewItem(label, value, note) {
  const item = element('div', 'overview-item');
  const display = Number.isFinite(value) ? countFormat.format(value) : '—';
  item.append(element('dt', '', label), element('dd', 'overview-value', display), element('dd', 'overview-note', note));
  return item;
}

function renderContext(payload) {
  const { context, audit } = payload;
  const { githubMerged, gitlabMerged, reviewed, repositories, peakDay, peakMerges } = audit.totals || {};
  const withGitlab = context.gitlabIncluded === true;
  const source = withGitlab ? 'GitHub + GitLab' : 'GitHub';
  document.querySelector('#dashboard-source').textContent = source;
  const period = document.querySelector('#dashboard-period');
  period.replaceChildren(element('strong', '', context.author || 'Unknown author'));
  if (context.coverage) {
    const start = new Date(`${context.coverage.from}T00:00:00Z`);
    const end = new Date(`${context.coverage.to}T00:00:00Z`);
    if (Number.isFinite(+start) && Number.isFinite(+end)) {
      const dateRange = coverageFormat.formatRange(start, end);
      period.append(element('span', '', dateRange));
    }
  }
  period.hidden = false;

  const overview = document.querySelector('#overview');
  const totalMerged = Number.isFinite(githubMerged) ? githubMerged + (gitlabMerged ?? 0) : null;
  const mergedDetail = withGitlab ? `${countFormat.format(githubMerged)} GitHub · ${countFormat.format(gitlabMerged)} GitLab` : 'GitHub';
  overview.replaceChildren(
    overviewItem(withGitlab ? 'Merged PRs & MRs' : 'Merged PRs', totalMerged, mergedDetail),
    overviewItem('PRs reviewed', reviewed, 'GitHub · other authors'),
    overviewItem('Repositories', repositories, 'Distinct repositories with merges'),
  );
  overview.hidden = false;

  const fields = document.querySelector('#context-details');
  fields.replaceChildren(
    scopeField('Sources', source),
    scopeField('GitHub review scope', formatReviewScope(context.reviewScope)),
    scopeField('Local timezone', context.timeZone || 'Unavailable'),
    scopeField('Business hours', `${formatBusinessHours(context.businessHours)} weekdays`),
    scopeField('Peak merge day', peakDay ? `${peakDay} · ${countFormat.format(peakMerges)} merges` : 'No peak merge day recorded'),
  );

  const milestoneSection = document.querySelector('#milestones');
  const milestoneList = document.querySelector('#milestone-items');
  milestoneList.replaceChildren();
  if (Array.isArray(context.milestones) && context.milestones.length > 0) {
    for (const milestone of context.milestones) {
      const item = element('li', 'milestone-chip');
      const color = typeof milestone.color === 'string' && /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(milestone.color) ? milestone.color : '#64748b';
      item.style.setProperty('--milestone-color', color);
      const label = typeof milestone.label === 'string' ? milestone.label : 'Milestone';
      const date = typeof milestone.date === 'string' ? milestone.date : '';
      item.append(element('span', 'milestone-label', label));
      if (date) {
        const time = element('time', 'milestone-date', date);
        time.dateTime = date;
        item.append(time);
      }
      milestoneList.append(item);
    }
    milestoneSection.hidden = false;
  } else {
    milestoneSection.hidden = true;
  }
  document.querySelector('#dashboard-context').hidden = false;
}

function chartTitle(payload, meta) {
  if (meta.id === 'merged') return payload.context.gitlabIncluded ? 'Merged PRs & MRs' : 'Merged PRs';
  return meta.title;
}

function seriesUnitFor(payload, meta, series) {
  if (meta.id === 'merged' && payload.context.gitlabIncluded !== true) return 'PRs';
  return seriesUnit(meta, series);
}

function makeSeriesControls(chart, instance, accent) {
  if (chart.series.length < 2) return null;
  const controls = element('div', 'series-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Toggle chart series');
  chart.series.forEach((series, index) => {
    const button = element('button', `series-toggle series-toggle--${series.type}`, series.label);
    button.type = 'button';
    button.style.setProperty('--series-color', seriesColor(chart, index, accent));
    button.setAttribute('aria-pressed', 'true');
    if (series.axis === 'y2') button.title = `${series.label} (right axis)`;
    button.addEventListener('click', () => {
      const wasVisible = button.getAttribute('aria-pressed') === 'true';
      if (wasVisible) instance.hide(seriesId(index));
      else instance.show(seriesId(index));
      button.setAttribute('aria-pressed', String(!wasVisible));
    });
    controls.append(button);
  });
  return controls;
}

function renderHeatmap(canvas, chart, meta, timezone) {
  const table = element('table', 'heatmap-table');
  const caption = element('caption', 'sr-only', `${meta.title} in ${timezone || 'the configured local timezone'}: merges by local hour and weekday.`);
  table.append(caption);
  const thead = document.createElement('thead');
  const heading = document.createElement('tr');
  const corner = element('th');
  corner.scope = 'col';
  corner.append(element('span', 'sr-only', 'Local hour'));
  heading.append(corner);
  chart.labels.forEach((day) => {
    const th = element('th', '', day);
    th.scope = 'col';
    heading.append(th);
  });
  thead.append(heading);
  table.append(thead);

  const values = chart.series.flatMap((series) => series.values).filter((value) => value !== null);
  const max = values.length ? Math.max(...values) : 0;
  const tbody = document.createElement('tbody');
  chart.series.forEach((series, rowIndex) => {
    const row = document.createElement('tr');
    const hour = element('th');
    hour.scope = 'row';
    const isMajorHour = rowIndex === 0 || Number.parseInt(series.label, 10) % 6 === 0;
    hour.append(element('span', isMajorHour ? 'heatmap-hour' : 'sr-only', series.label));
    row.append(hour);
    series.values.forEach((value, index) => {
      const cell = element('td', 'heatmap-cell');
      cell.append(element('span', 'sr-only', value === null ? 'No data' : countFormat.format(value)));
      cell.title = `${chart.labels[index]} ${series.label} · ${formatTooltipValue(value, 'merges')}`;
      if (value > 0 && max > 0) {
        cell.classList.add('heatmap-cell--active');
        cell.style.setProperty('--heat-level', `${Math.min(100, 18 + value / max * 82)}%`);
      } else if (value === null) {
        cell.classList.add('heatmap-cell--missing');
      }
      row.append(cell);
    });
    tbody.append(row);
  });
  table.append(tbody);
  canvas.classList.add('heatmap-wrap');
  canvas.setAttribute('role', 'group');
  canvas.setAttribute('aria-label', caption.textContent);
  const scale = element('div', 'heatmap-scale');
  scale.append(element('span', '', '0'), element('span', 'heatmap-ramp'), element('span', '', `${countFormat.format(max)} merges`));
  canvas.replaceChildren(table, scale);
}

function placeholderMessage(chart) {
  if (typeof chart.note === 'string' && chart.note.length) return chart.note;
  if (chart.id === 'ai-coauthors') return 'No commit-message coverage is available for this period.';
  if (chart.id === 'merge-ownership') return 'Merge ownership data is unavailable for this period.';
  if (chart.labels.length === 0) return 'No people or periods are available in this dataset.';
  if (chart.series.length === 0) return 'No series data is available for this chart.';
  return 'No observations are available for this period. Missing values are not interpreted as zero.';
}

function formatTick(value, unit) {
  const formatted = (Math.abs(value) >= 10_000 ? compactFormat : tickFormat).format(value);
  const suffix = { '%': '%', hours: 'h', ratio: '×' }[unit] || '';
  return `${formatted}${suffix}`;
}

function generateBillboard(payload, canvas, chart, meta, accent) {
  const byId = Object.fromEntries(chart.series.map((series, index) => [seriesId(index), series]));
  const entries = Object.entries(byId);
  const bars = entries.filter(([, series]) => series.type === 'bar').map(([id]) => id);
  const axes = Object.fromEntries(entries.map(([id, series]) => [id, series.axis || 'y']));
  const types = Object.fromEntries(entries.map(([id, series]) => [id, chartTypes[series.type]]));
  const names = Object.fromEntries(entries.map(([id, series]) => [id, series.label]));
  const colors = Object.fromEntries(entries.map(([id], index) => [id, seriesColor(chart, index, accent)]));
  const unitForAxis = (axis) => {
    const series = chart.series.find((item) => (item.axis || 'y') === axis);
    return series ? seriesUnitFor(payload, meta, series) : '';
  };
  const isPeople = chart.kind === 'people';
  const monthly = chart.kind === 'monthly';
  const coordinates = monthly ? chart.labels.map(label => `${label}-16`) : chart.labels;
  const columns = [['x', ...coordinates], ...entries.map(([id, series]) => [id, ...series.values])];
  const formatDate = date => date.toISOString().slice(0, monthly ? 7 : 10);
  const timeTick = monthly ? monthTick : weekTick;
  const secondaryId = entries.find(([, series]) => series.axis === 'y2')?.[0];
  if (secondaryId) canvas.style.setProperty('--secondary-color', colors[secondaryId]);
  const percentageMix = isStackedChart(chart) && unitForAxis('y') === '%' && chart.id !== 'outside-hours';
  const valueTick = axis => ({ culling: { max: 5, lines: false }, format: value => formatTick(value, unitForAxis(axis)) });
  const milestones = isPeople ? [] : (payload.context.milestones || []).filter(({ date }) => (
    date >= coordinates[0] && date <= coordinates.at(-1)
  ));
  const config = {
    bindto: canvas,
    data: {
      x: 'x',
      columns,
      types,
      axes,
      names,
      colors,
      order: null,
      xLocaltime: false,
      ...(isStackedChart(chart) && bars.length > 1 ? { groups: [bars] } : {}),
    },
    axis: {
      rotated: isPeople,
      x: {
        type: isPeople ? 'category' : 'timeseries',
        localtime: false,
        tick: { culling: { max: isPeople ? 12 : 5, lines: false }, multiline: false, ...(isPeople ? {} : { format: (date) => timeTick.format(date) }) },
      },
      y: {
        ...(percentageMix ? { min: 0, max: 100, padding: { top: 0, bottom: 0 } } : {}),
        tick: valueTick('y'),
      },
      y2: { show: Boolean(secondaryId), tick: valueTick('y2') },
    },
    transition: { duration: 160 },
    bar: { width: { ratio: 0.68 } },
    point: { r: 2 },
    line: { connectNull: false },
    legend: { show: false },
    grid: {
      x: { lines: milestones.map(({ date, label }, index) => ({ value: date, text: label, class: `milestone-line milestone-line-${index}` })) },
      y: { show: true, ticks: 4, lines: chart.id === 'review-ratio' ? [{ value: 1, text: '1:1' }] : [] },
    },
    tooltip: {
      order: 'desc',
      format: {
        title: (x) => isPeople ? escapeHtml(chart.labels[x] ?? '') : formatDate(x),
        name: escapeHtml,
        value: (value, _ratio, id) => formatTooltipValue(value, seriesUnitFor(payload, meta, byId[id])),
      },
    },
    zoom: isPeople ? { enabled: false } : { enabled: zoom(), type: 'drag', rescale: true },
  };
  const instance = bb.generate(config);
  milestones.forEach(({ color }, index) => {
    if (/^#[\da-f]{6}$/i.test(color)) {
      canvas.querySelector(`.milestone-line-${index}`)?.style.setProperty('--milestone-color', color);
    }
  });
  return instance;
}

function makeChartCard(payload, chart, accent) {
  const meta = chartMetadata(chart.id);
  const title = chartTitle(payload, meta);
  const isHeatmap = chart.kind === 'heatmap';
  const hasValues = hasChartValues(chart);
  const card = element('article', `chart-card chart-card--${chart.kind}`);
  card.setAttribute('aria-labelledby', `title-${chart.id}`);
  const header = element('header', 'chart-header');
  const heading = element('h3', '', title);
  heading.id = `title-${chart.id}`;
  header.append(heading, element('span', 'cadence', cadence[chart.kind]));
  card.append(header);

  const canvas = element('div', 'chart-canvas');
  if (isHeatmap) {
    renderHeatmap(canvas, chart, meta, payload.context.timeZone);
  } else if (hasValues) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${title}. ${meta.description}`);
  } else {
    canvas.classList.add('chart-canvas--empty');
    canvas.append(element('p', 'chart-note', placeholderMessage(chart)));
  }
  card.append(canvas);

  const mount = () => {
    if (!isHeatmap && hasValues) {
      const instance = generateBillboard(payload, canvas, chart, meta, accent);
      const controls = makeSeriesControls(chart, instance, accent);
      if (controls) card.append(controls);
    }
  };
  return { card, mount };
}

export function renderDashboard(payload) {
  validateDashboard(payload);
  renderContext(payload);
  const target = document.querySelector('#charts');
  target.replaceChildren();
  if (payload.charts.length === 0) {
    const empty = element('section', 'empty-dashboard');
    empty.append(element('h2', '', 'No merged records in this dataset'), element('p', '', 'The metrics contract provides no chart panels until at least one merged record is available.'));
    target.append(empty);
    return;
  }
  const byId = new Map(payload.charts.map((chart) => [chart.id, chart]));
  const mounts = [];
  const groups = SECTIONS.map(({ id, title, color, charts }) => {
    const section = element('section', 'chart-section');
    section.style.setProperty('--section-color', color);
    section.setAttribute('aria-labelledby', `section-${id}`);
    const heading = element('h2', 'section-title', title);
    heading.id = `section-${id}`;
    const grid = element('div', charts.length === 2 ? 'chart-grid chart-grid--pair' : 'chart-grid');
    for (const chartId of charts) {
      const { card, mount } = makeChartCard(payload, byId.get(chartId), color);
      grid.append(card);
      mounts.push(mount);
    }
    section.append(heading, grid);
    return section;
  });
  target.replaceChildren(...groups);
  mounts.forEach((mount) => mount());
}
