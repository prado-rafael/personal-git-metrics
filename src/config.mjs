import { readFile } from 'node:fs/promises';

function requireSetting(condition, key, expectation) {
  if (!condition) throw new Error(`Invalid dashboard setting "${key}": ${expectation}.`);
}

function object(value, key, keys) {
  requireSetting(value !== null && typeof value === 'object' && !Array.isArray(value), key, 'expected an object');
  for (const field of Object.keys(value)) {
    requireSetting(keys.includes(field), `${key}.${field}`, 'unknown setting');
  }
  for (const field of keys) requireSetting(Object.hasOwn(value, field), `${key}.${field}`, 'missing setting');
}

const githubName = /^[a-zA-Z0-9][a-zA-Z0-9-]*$/;
const gitlabName = /^[a-zA-Z0-9_.-]+$/;
const nonblank = value => typeof value === 'string' && value.trim() !== '';
const integer = (value, min, max = Infinity) => Number.isSafeInteger(value) && value >= min && value <= max;

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function regex(value, key, nullable = false) {
  if (nullable && value === null) return;
  requireSetting(nonblank(value), key, 'expected a regex string');
  try { new RegExp(value, 'i'); } catch {
    requireSetting(false, key, 'expected a valid JavaScript regex');
  }
}

function httpsBase(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export function validateConfig(config) {
  object(config, 'config', [
    'github', 'gitlab', 'period', 'timeZone', 'businessHours', 'jiraKeyPattern',
    'botReviewers', 'aiCoauthorPattern', 'sizeBuckets', 'milestones', 'presentation',
  ]);
  const { github, gitlab, period, businessHours, sizeBuckets, milestones, presentation } = config;
  object(github, 'github', ['username', 'organization']);
  requireSetting(typeof github.username === 'string' && githubName.test(github.username), 'github.username', 'expected a GitHub login');
  requireSetting(github.organization === null || (
    typeof github.organization === 'string' && githubName.test(github.organization)
  ), 'github.organization', 'expected an organization login or null');

  object(gitlab, 'gitlab', ['enabled', 'username', 'baseUrl']);
  requireSetting(typeof gitlab.enabled === 'boolean', 'gitlab.enabled', 'expected true or false');
  requireSetting((!gitlab.enabled && gitlab.username === null) || (
    typeof gitlab.username === 'string' && gitlabName.test(gitlab.username)
  ), 'gitlab.username', 'expected a GitLab login when enabled');
  requireSetting(httpsBase(gitlab.baseUrl), 'gitlab.baseUrl', 'expected an HTTPS base URL without credentials, query or fragment');

  object(period, 'period', ['since']);
  requireSetting(dateOnly(period.since), 'period.since', 'expected a real date (YYYY-MM-DD)');
  requireSetting(nonblank(config.timeZone), 'timeZone', 'expected an IANA timezone');
  try { new Intl.DateTimeFormat('en', { timeZone: config.timeZone }); } catch {
    requireSetting(false, 'timeZone', 'expected a supported IANA timezone');
  }
  requireSetting(Array.isArray(businessHours) && businessHours.length === 2
    && integer(businessHours[0], 0, 23) && integer(businessHours[1], 1, 24)
    && businessHours[0] < businessHours[1], 'businessHours', 'expected an increasing [start, end] range in whole hours');
  requireSetting(Array.isArray(config.botReviewers) && config.botReviewers.every(nonblank), 'botReviewers', 'expected a list of reviewer logins');
  regex(config.jiraKeyPattern, 'jiraKeyPattern', true);
  regex(config.aiCoauthorPattern, 'aiCoauthorPattern');

  requireSetting(Array.isArray(sizeBuckets) && sizeBuckets.length > 0, 'sizeBuckets', 'expected non-empty [label, limit] pairs');
  let previous = 0;
  const labels = new Set();
  for (const [index, bucket] of sizeBuckets.entries()) {
    const key = `sizeBuckets[${index}]`;
    requireSetting(Array.isArray(bucket) && bucket.length === 2 && nonblank(bucket[0]), key, 'expected a [label, limit] pair');
    const [label, limit] = bucket;
    requireSetting(!labels.has(label), key, 'bucket labels must be unique');
    labels.add(label);
    if (index === sizeBuckets.length - 1) {
      requireSetting(limit === null, key, 'the last limit must be null (unbounded)');
    } else {
      requireSetting(integer(limit, previous + 1), key, 'exclusive limits must be positive and strictly increasing');
      previous = limit;
    }
  }

  requireSetting(Array.isArray(milestones), 'milestones', 'expected a list of date markers');
  milestones.forEach((milestone, i) => {
    const key = `milestones[${i}]`;
    object(milestone, key, ['date', 'label', 'color']);
    requireSetting(dateOnly(milestone.date), `${key}.date`, 'expected a real date (YYYY-MM-DD)');
    requireSetting(nonblank(milestone.label), `${key}.label`, 'expected a label');
    requireSetting(typeof milestone.color === 'string' && /^#[0-9a-f]{6}$/i.test(milestone.color), `${key}.color`, 'expected a hex color (#RRGGBB)');
  });
  object(presentation, 'presentation', ['rollingWeeks', 'topRepositories', 'topPeople']);
  for (const [key, value] of Object.entries(presentation)) {
    requireSetting(integer(value, 1, 100), `presentation.${key}`, 'expected an integer from 1 to 100');
  }
  return config;
}

export async function loadConfig(url = new URL('../dashboard.config.json', import.meta.url)) {
  let source;
  try {
    source = await readFile(url, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('Create dashboard.config.json from dashboard.config.example.json first.');
  }
  let config;
  try { config = JSON.parse(source); } catch {
    throw new Error('Dashboard configuration is not valid JSON.');
  }
  return validateConfig(config);
}
