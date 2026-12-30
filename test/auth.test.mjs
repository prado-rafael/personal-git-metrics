import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCollectionEnv } from '../src/auth.mjs';

const config = { gitlab: { enabled: true, baseUrl: 'https://gitlab.example/api/v4' } };

test('uses the local CLI sessions and refreshes GitLab before reading its token', async () => {
  const commands = [];
  const env = await resolveCollectionEnv(config, { env: {}, run: async (file, args) => {
    commands.push([file, ...args]);
    if (file === 'gh') return 'github-cli-token\n';
    if (args[0] === 'config') return 'gitlab-cli-token\n';
    return '';
  } });
  assert.deepEqual(commands, [
    ['gh', 'auth', 'token', '--hostname', 'github.com'],
    ['glab', 'api', '--hostname', 'gitlab.example', 'user', '--silent'],
    ['glab', 'config', 'get', 'token', '--host', 'gitlab.example'],
  ]);
  assert.deepEqual(env, { GITHUB_TOKEN: 'github-cli-token', GITLAB_TOKEN: 'gitlab-cli-token' });
});

test('explicit tokens bypass the CLIs and GITHUB_TOKEN takes precedence over GH_TOKEN', async () => {
  const run = async () => assert.fail('CLI should not be called');
  const env = { GITHUB_TOKEN: 'github-primary', GH_TOKEN: 'github-alias', GITLAB_TOKEN: 'gitlab-explicit' };
  assert.deepEqual(await resolveCollectionEnv(config, { env, run }), {
    GITHUB_TOKEN: 'github-primary', GITLAB_TOKEN: 'gitlab-explicit',
  });
  delete env.GITHUB_TOKEN;
  assert.deepEqual(await resolveCollectionEnv(config, { env, run }), {
    GITHUB_TOKEN: 'github-alias', GITLAB_TOKEN: 'gitlab-explicit',
  });
});

test('does not run glab when GitLab is disabled', async () => {
  const commands = [];
  const env = await resolveCollectionEnv({ gitlab: { enabled: false } }, {
    env: {},
    run: async (file) => {
      commands.push(file);
      return 'github-cli-token';
    },
  });
  assert.deepEqual(commands, ['gh']);
  assert.deepEqual(env, { GITHUB_TOKEN: 'github-cli-token' });
});

test('explains missing CLI credentials without returning CLI output', async () => {
  await assert.rejects(resolveCollectionEnv(config, { env: {}, run: async () => '  ' }), /gh auth login.*GITHUB_TOKEN/);
  await assert.rejects(resolveCollectionEnv(config, {
    env: { GH_TOKEN: 'github-explicit' },
    run: async () => { throw new Error('sensitive CLI output'); },
  }), { message: 'GitLab token unavailable for gitlab.example. Run `glab auth login --hostname gitlab.example` or set GITLAB_TOKEN.' });
});
