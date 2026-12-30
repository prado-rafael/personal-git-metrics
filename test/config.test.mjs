import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.mjs';

const example = JSON.parse(await readFile(new URL('../dashboard.config.example.json', import.meta.url)));
const fresh = () => structuredClone(example);

test('the single shared example is complete and valid', () => {
  const config = fresh();
  assert.equal(validateConfig(config), config);
});

test('accepts a whole organization and rejects input that could change a search qualifier', () => {
  const config = fresh();
  config.github.organization = 'example-org';
  assert.equal(validateConfig(config), config);
  config.github.username = 'user is:closed';
  assert.throws(() => validateConfig(config), /github.username/);
});

test('rejects removed settings instead of silently ignoring them', () => {
  const config = fresh();
  config.github.repositories = [];
  assert.throws(() => validateConfig(config), /github.repositories.*unknown setting/);
  delete config.github.repositories;
  config.period.monthsBack = 12;
  assert.throws(() => validateConfig(config), /period.monthsBack.*unknown setting/);
});

test('validates dates, local business hours, regexes and bucket thresholds', () => {
  for (const [path, value, expected] of [
    ['period', {}, /period.since/],
    ['period', { since: null }, /period.since/],
    ['period', { since: '2026-02-30' }, /period.since/],
    ['businessHours', [20, 9], /businessHours/],
    ['timeZone', 'Not a timezone', /timeZone/],
    ['jiraKeyPattern', '[', /jiraKeyPattern/],
    ['sizeBuckets', [['S', 100], ['M', 90], ['L', null]], /sizeBuckets/],
  ]) {
    assert.throws(() => validateConfig({ ...fresh(), [path]: value }), expected);
  }
});

test('tokens are environment-only and GitLab token destinations must be HTTPS URLs', () => {
  const config = fresh();
  config.gitlab.token = 'fake';
  assert.throws(() => validateConfig(config), /unknown setting/);
  delete config.gitlab.token;
  config.gitlab.baseUrl = 'http://gitlab.example.com';
  assert.throws(() => validateConfig(config), /gitlab.baseUrl/);
});
