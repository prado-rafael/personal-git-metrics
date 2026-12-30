import { setTimeout as delay } from 'node:timers/promises';

const RETRYABLE_GATEWAY_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [500, 1000];

export function parseSince(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError('config.period.since must be YYYY-MM-DD');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new TypeError('config.period.since must be a valid YYYY-MM-DD date');
  }
  return date;
}

export function toUtcIso(value) {
  if (value == null || value === '') return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid timestamp returned by API: ${String(value)}`);
  }
  return date.toISOString();
}

export async function requestJson(fetchImpl, url, init, description) {
  let response;
  for (let attempt = 0; ; attempt += 1) {
    response = await fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(30_000) });
    const retryDelay = RETRY_DELAYS_MS[attempt];
    if (retryDelay === undefined || !RETRYABLE_GATEWAY_STATUSES.has(response?.status)) break;
    await response.body?.cancel().catch(() => {});
    await delay(retryDelay);
  }
  if (!response || response.ok === false || (response.status != null && response.status >= 400)) {
    const status = response?.status == null ? 'unknown status' : `HTTP ${response.status}`;
    throw new Error(`${description} failed (${status})`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${description} returned invalid JSON`);
  }
}

export class GraphqlNoDataError extends Error {}

export async function requestGraphql(fetchImpl, { url, token, query, variables, authHeader = 'Authorization' }) {
  const authValue = authHeader === 'Authorization' ? `Bearer ${token}` : token;
  const payload = await requestJson(fetchImpl, url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [authHeader]: authValue,
    },
    body: JSON.stringify({ query, variables }),
  }, `GraphQL request to ${new URL(url).hostname}`);
  if (payload?.errors?.length) {
    throw new Error(`GraphQL request failed: ${payload.errors.map((error) => error.message || 'unknown error').join('; ')}`);
  }
  if (!payload?.data) {
    if (typeof payload?.message === 'string' && payload.message) {
      throw new Error(`GraphQL request failed: ${payload.message}`);
    }
    throw new GraphqlNoDataError('GraphQL request returned no data');
  }
  return payload.data;
}

// Report first and last items immediately; throttle fast loops in between.
export function itemProgress(onProgress, label, total) {
  if (!onProgress) return () => {};
  let lastUpdate = 0;
  const report = (completed) => {
    const now = performance.now();
    if (completed > 1 && completed < total && now - lastUpdate < 2_000) return;
    onProgress(`${label}: ${completed}/${total} complete (${total - completed} left)`);
    lastUpdate = now;
  };
  report(0);
  return report;
}

export function dedupeByUrl(records) {
  const seen = new Set();
  return records.filter((record) => {
    if (!record.url || seen.has(record.url)) return false;
    seen.add(record.url);
    return true;
  });
}
