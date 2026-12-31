// Checks that offline.json lists every file the site is made of, so none is missing offline.
// Course files are not listed there: sw.js finds them through courses/index.json.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const json = (path) => JSON.parse(read(path));
const list = json('offline.json');

test('offline.json lists every script, style, font and icon', () => {
  const site = ['js', 'css', 'fonts', 'icons'].flatMap((dir) => readdirSync(
    new URL(`${dir}/`, root),
    { recursive: true, withFileTypes: true },
  ).filter((f) => f.isFile() && !f.name.endsWith('.txt'))
    .map((f) => `${f.parentPath}/${f.name}`.slice(root.pathname.length).replace(/\/+/g, '/')));
  const needed = ['./', 'manifest.webmanifest', 'icon.svg', ...site];
  assert.deepEqual(needed.filter((f) => !list.includes(f)), [], 'add these to offline.json');
  assert.deepEqual(list.filter((f) => !needed.includes(f)), [], 'remove these from offline.json');
  assert.equal(new Set(list).size, list.length, 'a file is listed twice');
});

test('everything index.html and the manifest point to is relative, exists and is listed', () => {
  const manifest = json('manifest.webmanifest');
  const links = [
    ...[...read('index.html').matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]),
    ...manifest.icons.map((i) => i.src),
  ];
  for (const link of links) {
    assert.ok(existsSync(new URL(link, root)), link);
    assert.ok(list.includes(link), link);
  }
  // The site lives in a folder on GitHub Pages, so a path from the root would leave it.
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
});
