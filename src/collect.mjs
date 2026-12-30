import { collectGitHub } from './collect/github.mjs';
import { collectGitLab } from './collect/gitlab.mjs';

export async function collectSnapshots(config, {
  github = {},
  gitlab = {},
  fetchImpl = globalThis.fetch,
  env = process.env,
  now = new Date(),
  onProgress,
} = {}) {
  if (!config || typeof config !== 'object') throw new TypeError('config is required');
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TypeError('now must be a valid Date');
  }
  const githubConfig = config.github;
  if (!githubConfig) throw new TypeError('config.github is required');
  const gitlabConfig = config.gitlab || { enabled: false };
  const environment = env || {};

  const [githubSnapshot, gitlabSnapshot] = await Promise.all([
    collectGitHub(githubConfig, {
      fetchImpl: github.fetchImpl || fetchImpl,
      token: environment.GITHUB_TOKEN || environment.GH_TOKEN,
      now,
      period: config.period,
      botReviewers: config.botReviewers,
      aiCoauthorPattern: config.aiCoauthorPattern,
      endpoint: github.endpoint,
      onProgress,
    }),
    collectGitLab(gitlabConfig, {
      fetchImpl: gitlab.fetchImpl || fetchImpl,
      token: environment.GITLAB_TOKEN,
      now,
      period: config.period,
      aiCoauthorPattern: config.aiCoauthorPattern,
      baseUrl: gitlab.baseUrl || gitlabConfig.baseUrl,
      onProgress,
    }),
  ]);
  return { github: githubSnapshot, gitlab: gitlabSnapshot };
}
