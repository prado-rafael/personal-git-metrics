// Keep the original dashboard's ten groups and chart order.
export const SECTIONS = [
  { id: 'throughput', title: 'Throughput', color: '#2563c4', charts: ['merged', 'reviewed', 'active-days'] },
  { id: 'size-scope', title: 'Size & scope', color: '#7254a3', charts: ['size', 'size-mix', 'repo-mix'] },
  { id: 'cycle-times', title: 'Cycle times', color: '#127c73', charts: ['open-to-merge', 'lead-time', 'coding-time'] },
  { id: 'review-waits', title: 'Review waits', color: '#b95522', charts: ['first-review', 'first-approval', 'approval-to-merge'] },
  { id: 'quality', title: 'Quality', color: '#bb4653', charts: ['rework', 'reverts', 'self-merge'] },
  { id: 'work-mix', title: 'Nature of the work', color: '#7254a3', charts: ['work-mix', 'traceability', 'ai-coauthors'] },
  { id: 'collaboration', title: 'Collaboration', color: '#2563c4', charts: ['review-ratio', 'authors', 'merge-ownership'] },
  { id: 'people', title: 'People', color: '#7254a3', charts: ['top-reviewers', 'top-authors', 'review-response'] },
  { id: 'work-patterns', title: 'Flow & work patterns', color: '#127c73', charts: ['wip', 'merge-heatmap', 'outside-hours'] },
  { id: 'breadth-churn', title: 'Repository breadth & code churn', color: '#2563c4', charts: ['repos', 'line-churn'] },
];

const categories = ['#2563c4', '#168477', '#e39739', '#795da7', '#bb4653', '#648639', '#78879b'];
const chartPalettes = {
  'size-mix': ['#239a83', '#89b94b', '#e2b444', '#dc823a', '#b94750'],
  'merge-ownership': ['#2563c4', '#84acd8', '#df973c'],
  'outside-hours': ['#dd9139', '#bd4e50'],
  'line-churn': ['#188061', '#bb4653', '#526178'],
};

export function seriesColor(chart, index, accent) {
  const series = chart.series[index];
  const explicit = Object.hasOwn(chartPalettes, chart.id) ? chartPalettes[chart.id][index] : null;
  if (explicit) return explicit;
  if (series.label === 'no AI trailer') return '#b9c4d1';
  if (series.label === 'Other repos') return '#8694a7';
  if (series.axis === 'y2') return '#526178';
  if (series.label === 'P90') return '#8794ac';
  if (index > 0 && series.type === 'line') return '#263b57';
  return chart.stacked ? categories[index % categories.length] : accent;
}
