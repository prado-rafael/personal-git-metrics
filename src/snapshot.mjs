import { readFile } from 'node:fs/promises';
import { writeFileAtomically } from './file.mjs';

export const SNAPSHOT_VERSION = 1;

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function collectionSettings(config) {
  return {
    github: {
      username: config.github.username,
      organization: config.github.organization,
    },
    gitlab: config.gitlab?.enabled
      ? {
        enabled: true,
        username: config.gitlab.username,
        baseUrl: config.gitlab.baseUrl,
      }
      : { enabled: false },
    period: { since: config.period.since },
    botReviewers: [...config.botReviewers],
    aiCoauthorPattern: config.aiCoauthorPattern,
  };
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (plainObject(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sameJson(left, right) {
  return canonicalJson(left) === canonicalJson(right);
}

function invalidSnapshot() {
  return new Error('Collection snapshot has an invalid format. Run `make run` to replace it.');
}

function validateResults(results) {
  if (!plainObject(results) || !plainObject(results.github) || !plainObject(results.gitlab)
      || !Array.isArray(results.github.prs) || !Array.isArray(results.github.reviewed_prs)
      || results.github.reviewed_prs_scope !== 'all_states' || !Array.isArray(results.gitlab.prs)
      || !results.github.prs.every(plainObject) || !results.github.reviewed_prs.every(plainObject)
      || !results.gitlab.prs.every(plainObject)) {
    throw invalidSnapshot();
  }
}

function validateEnvelope(snapshot) {
  if (!plainObject(snapshot)
      || Object.keys(snapshot).sort().join(',') !== 'collectedAt,collectionSettings,results,version'
      || snapshot.version !== SNAPSHOT_VERSION
      || typeof snapshot.collectedAt !== 'string'
      || !Number.isFinite(Date.parse(snapshot.collectedAt))
      || new Date(snapshot.collectedAt).toISOString() !== snapshot.collectedAt
      || !plainObject(snapshot.collectionSettings)
      || !plainObject(snapshot.collectionSettings.github)
      || !plainObject(snapshot.collectionSettings.gitlab)
      || !plainObject(snapshot.collectionSettings.period)
      || !Array.isArray(snapshot.collectionSettings.botReviewers)
      || typeof snapshot.collectionSettings.aiCoauthorPattern !== 'string') {
    throw invalidSnapshot();
  }
  validateResults(snapshot.results);
  return snapshot;
}

export function createSnapshot(config, results, collectedAt = new Date()) {
  if (!(collectedAt instanceof Date) || !Number.isFinite(collectedAt.getTime())) {
    throw new TypeError('collectedAt must be a valid Date');
  }
  const snapshot = {
    version: SNAPSHOT_VERSION,
    collectedAt: collectedAt.toISOString(),
    collectionSettings: collectionSettings(config),
    results,
  };
  return validateEnvelope(snapshot);
}

export async function writeSnapshot(destination, config, results, collectedAt = new Date()) {
  const snapshot = createSnapshot(config, results, collectedAt);
  await writeFileAtomically(destination, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
}

export async function readSnapshot(destination, config) {
  let source;
  try {
    source = await readFile(destination, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('Collection snapshot is missing. Run `make run` before rendering.');
    }
    throw error;
  }

  let snapshot;
  try {
    snapshot = JSON.parse(source);
  } catch {
    throw new Error('Collection snapshot is not valid JSON. Run `make run` to replace it.');
  }
  validateEnvelope(snapshot);
  if (config && !sameJson(snapshot.collectionSettings, collectionSettings(config))) {
    throw new Error('Collection settings have changed since this snapshot was collected. Run `make run` to refresh it.');
  }
  return snapshot;
}
