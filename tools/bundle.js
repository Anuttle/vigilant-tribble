#!/usr/bin/env node
/**
 * Pack the whole game into one self-contained .html file that opens with a
 * double-click (no server). Only Three.js still comes from its CDN.
 *
 *   node tools/bundle.js [--out dist/lifelines.html] [--film medieval|modern|none]
 *
 * Modules are embedded as readable text and turned into blob URLs at
 * start-up, joined by an import map: no build step or dependencies, and the
 * source in the file is the source in src/.
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PREFIX = 'lifelines/';

async function sources(dir) {
  const out = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sources(path)));
    else if (entry.name.endsWith('.js')) out.push(path);
  }
  return out.sort();
}

/** './x.js' inside src/ui/a.js -> 'lifelines/src/ui/x.js' (static, re-exports and dynamic). */
function absoluteImports(code, path) {
  const fix = (spec) => `${PREFIX}${posix.join(posix.dirname(path), spec)}`;
  return code
    .replace(/(^|\n)((?:import|export)\b[^;'"]*?\bfrom\s*)(['"])(\.{1,2}\/[^'"]+)\3/g, (_, nl, head, q, spec) => `${nl}${head}${q}${fix(spec)}${q}`)
    .replace(/(^|\n)(import\s*)(['"])(\.{1,2}\/[^'"]+)\3/g, (_, nl, head, q, spec) => `${nl}${head}${q}${fix(spec)}${q}`)
    .replace(/(\bimport\(\s*)(['"])(\.{1,2}\/[^'"]+)\2/g, (_, head, q, spec) => `${head}${q}${fix(spec)}${q}`);
}

export async function bundle({ film = 'medieval' } = {}) {
  const html = await readFile(join(root, 'index.html'), 'utf8');
  const css = await readFile(join(root, 'src/ui/styles.css'), 'utf8');
  const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const modules = [];
  for (const path of await sources('src')) {
    const code = absoluteImports(await readFile(join(root, path), 'utf8'), path);
    if (/<\/script/i.test(code)) throw new Error(`${path} contains "</script", which can't be embedded`);
    modules.push(`<script type="text/plain" data-module="${path}">\n${code}</script>`);
  }
  const boot = `
      // Give every embedded module a URL, name them in an import map, start.
      const imports = ${JSON.stringify(imports)};
      for (const el of document.querySelectorAll('script[data-module]')) {
        imports['${PREFIX}' + el.dataset.module] = URL.createObjectURL(new Blob([el.textContent], { type: 'text/javascript' }));
      }
      const map = document.createElement('script');
      map.type = 'importmap';
      map.textContent = JSON.stringify({ imports });
      document.head.append(map);
      const main = document.createElement('script');
      main.type = 'module';
      main.textContent = "import '${PREFIX}src/ui/main.js';";
      document.body.append(main);`;
  return html
    .replace('<html lang="en">', film === 'none' ? '<html lang="en">' : `<html lang="en" data-film="${film}">`)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>\n${css}</style>`)
    .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
    .replace(/<script type="module" src="[^"]*"><\/script>/, () => `${modules.join('\n')}\n    <script>${boot}\n    </script>`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const out = resolve(root, arg('out', 'dist/lifelines.html'));
  const html = await bundle({ film: arg('film', 'medieval') });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, html);
  console.log(`${out} (${Math.round(html.length / 1024)} KB)`);
}
