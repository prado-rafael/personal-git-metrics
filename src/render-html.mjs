import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { validateDashboard } from '../web/contract.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const templatePath = fileURLToPath(new URL('../index.html', import.meta.url));
const entryPoint = fileURLToPath(new URL('../web/main.mjs', import.meta.url));

function fillTemplate(template, parts) {
  const remaining = new Set(Object.keys(parts));
  const html = template.replace(/__DASHBOARD_(?:STYLES|DATA|SCRIPT)__/g, marker => {
    if (!remaining.delete(marker)) throw new Error(`Duplicate HTML template marker: ${marker}.`);
    return parts[marker];
  });
  if (remaining.size) throw new Error(`Missing HTML template markers: ${[...remaining].join(', ')}.`);
  return html;
}

function serializeDashboard(payload) {
  return JSON.stringify(payload).replace(/[<>&\u2028\u2029]/g, (character) => ({
    '<': '\\u003c',
    '>': '\\u003e',
    '&': '\\u0026',
    '\u2028': '\\u2028',
    '\u2029': '\\u2029',
  })[character]);
}

export async function buildDashboardHtml(payload) {
  validateDashboard(payload);
  const [template, result] = await Promise.all([
    readFile(templatePath, 'utf8'),
    build({
      absWorkingDir: projectRoot,
      entryPoints: [entryPoint],
      bundle: true,
      write: false,
      outdir: 'out',
      entryNames: 'dashboard',
      format: 'iife',
      platform: 'browser',
      target: ['es2022'],
      supported: { 'inline-script': true, 'inline-style': true },
      minify: true,
      legalComments: 'eof',
    }),
  ]);
  const javascript = result.outputFiles.find(({ path }) => path.endsWith('.js'))?.text;
  const stylesheet = result.outputFiles.find(({ path }) => path.endsWith('.css'))?.text;
  if (javascript === undefined || stylesheet === undefined) {
    throw new Error('esbuild did not emit both the dashboard JavaScript and stylesheet.');
  }
  // A comment opener and a literal script opener together can change the HTML tokenizer's script state.
  if (/<\/script/i.test(javascript) || (javascript.includes('<!--') && /<script/i.test(javascript))
      || /<\/style/i.test(stylesheet)) {
    throw new Error('The generated dashboard bundle cannot be embedded safely in HTML.');
  }
  return fillTemplate(template, {
    __DASHBOARD_STYLES__: stylesheet,
    __DASHBOARD_DATA__: serializeDashboard(payload),
    __DASHBOARD_SCRIPT__: javascript,
  });
}
