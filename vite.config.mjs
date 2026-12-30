import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig(({ command, mode, isPreview }) => {
  const demo = mode === 'demo';
  const publicDir = `.local/site/${demo ? 'demo' : 'personal'}`;
  if (!demo && (command === 'build' || isPreview)) {
    throw new Error('Only the fictional demo can be built. Use make run for personal data.');
  }
  if (!isPreview && !existsSync(new URL(`./${publicDir}/dashboard.json`, import.meta.url))) {
    throw new Error(demo
      ? 'No demo data. Run npm run dev:demo or npm run build:demo.'
      : 'No personal dashboard yet. Run make run first.');
  }
  return {
    base: './',
    clearScreen: demo,
    publicDir,
    build: { outDir: '.local/build/demo' },
    server: {
      host: '127.0.0.1',
      fs: {
        deny: [
          '**/.env', '**/.env.*', '**/*.{crt,pem,key}', '**/.git/**', '**/.pi/**',
          '**/.local/**', '**/dashboard.config.json', '**/personal_pr_data*.json',
          '**/personal_mr_data*.json', '**/personal_dashboard*',
        ],
      },
    },
    preview: { host: '127.0.0.1' },
  };
});
