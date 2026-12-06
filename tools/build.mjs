#!/usr/bin/env node
// Builds the self-contained index.html for Moth & Lantern.
//
// Reads src/game.html (template), src/game.css, src/game.js and every
// assets/src/**/*.svg, then inlines them all into index.html at the repo root.
// No dependencies: plain Node (tested with Node 24).
//
//   node tools/build.mjs

import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (...parts) => path.join(root, ...parts);

async function loadSvgs() {
  const dir = rel('assets', 'src');
  const files = (await readdir(dir, { recursive: true }))
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.split(path.sep).join('/'))
    .sort();

  const assets = new Map();
  for (const file of files) {
    const name = path.basename(file, '.svg');
    if (assets.has(name)) {
      throw new Error(`Duplicate asset name "${name}" (${assets.get(name).file} and ${file})`);
    }
    const svg = (await readFile(path.join(dir, file), 'utf8')).trim();
    if (!svg.startsWith('<svg')) throw new Error(`${file} does not look like an SVG`);
    assets.set(name, { file, svg });
  }
  return assets;
}

// Prefer readable template literals; fall back to JSON strings if an SVG ever
// contains characters that would break a template literal.
function svgLiteral(svg) {
  if (/[`\\]|\$\{|<\/script/i.test(svg)) {
    return JSON.stringify(svg).replace(/<\//g, '<\\/');
  }
  return '`\n' + svg + '\n`';
}

function buildAssetScript(assets) {
  const lines = [
    '// Hand-written SVG art from assets/src, inlined by tools/build.mjs.',
    'const SVG_ASSETS = {',
  ];
  for (const [name, { file, svg }] of assets) {
    lines.push(`  // assets/src/${file}`);
    lines.push(`  ${JSON.stringify(name)}: ${svgLiteral(svg)},`);
  }
  lines.push('};');
  return lines.join('\n');
}

function fill(template, key, value) {
  const token = `{{${key}}}`;
  const count = template.split(token).length - 1;
  if (count !== 1) throw new Error(`Expected exactly one ${token} in src/game.html, found ${count}`);
  return template.replace(token, () => value);
}

function assertNoScriptClose(label, text) {
  if (/<\/script/i.test(text)) throw new Error(`${label} contains "</script", which would break the inline script`);
}

const [template, css, js, assets] = await Promise.all([
  readFile(rel('src', 'game.html'), 'utf8'),
  readFile(rel('src', 'game.css'), 'utf8'),
  readFile(rel('src', 'game.js'), 'utf8'),
  loadSvgs(),
]);

assertNoScriptClose('src/game.js', js);
const assetScript = buildAssetScript(assets);

const favicon = assets.get('moth-idle') || assets.values().next().value;
const faviconUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(favicon.svg);

let html = template;
html = fill(html, 'FAVICON', faviconUrl);
html = fill(html, 'GAME_CSS', css.trim());
html = fill(html, 'SVG_ASSETS', assetScript);
html = fill(html, 'GAME_JS', js.trim());
html = html.replace(
  /^<!doctype html>\n/i,
  '<!doctype html>\n<!-- Built by tools/build.mjs from src/ and assets/src/. Edit those files, then run: node tools/build.mjs -->\n',
);

await writeFile(rel('index.html'), html);
console.log(`Wrote index.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB, ${assets.size} SVG assets)`);
