import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function runCli(file, args) {
  const { stdout } = await execFileAsync(file, args, { encoding: 'utf8', timeout: 30_000 });
  return stdout;
}

async function tokenFromCli(readToken, message) {
  let token;
  try {
    token = (await readToken()).trim();
  } catch {
    // Do not surface CLI output, which may contain credentials.
  }
  if (!token) throw new Error(message);
  return token;
}

export async function resolveCollectionEnv(config, { env = process.env, run = runCli } = {}) {
  const githubToken = env.GITHUB_TOKEN || env.GH_TOKEN || await tokenFromCli(
    () => run('gh', ['auth', 'token', '--hostname', 'github.com']),
    'GitHub token unavailable. Run `gh auth login --hostname github.com` or set GITHUB_TOKEN (or GH_TOKEN).',
  );
  if (!config.gitlab?.enabled) return { GITHUB_TOKEN: githubToken };

  const host = new URL(config.gitlab.baseUrl).host;
  const gitlabToken = env.GITLAB_TOKEN || await tokenFromCli(async () => {
    // Let glab refresh its OAuth session before reading the stored token.
    await run('glab', ['api', '--hostname', host, 'user', '--silent']);
    return run('glab', ['config', 'get', 'token', '--host', host]);
  }, `GitLab token unavailable for ${host}. Run \`glab auth login --hostname ${host}\` or set GITLAB_TOKEN.`);

  return { GITHUB_TOKEN: githubToken, GITLAB_TOKEN: gitlabToken };
}
