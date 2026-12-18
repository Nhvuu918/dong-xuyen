import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const home = await readFile(new URL('app/home.tsx', root), 'utf8');
const css = await readFile(new URL('app/frontend-foundation.css', root), 'utf8');
const layout = await readFile(new URL('app/layout.tsx', root), 'utf8');

test('home screen keeps all core product destinations discoverable', () => {
  for (const href of ['/map','/community','/games','/store','/notifications','/login']) assert.ok(home.includes(href), `missing ${href}`);
  assert.match(home, /aria-label="Điều hướng chính"/);
  assert.match(home, /aria-expanded=\{open\}/);
});

test('frontend foundation defines responsive desktop, tablet and mobile layouts', () => {
  assert.match(css, /@media\(max-width:1080px\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:420px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('frontend foundation is loaded globally without replacing existing theme and feature styles', () => {
  assert.ok(layout.includes("import './tokens.css'"));
  assert.ok(layout.includes("import './globals.css'"));
  assert.ok(layout.includes("import './frontend-foundation.css'"));
  assert.ok(layout.includes("import './chat.css'"));
  assert.ok(layout.includes("import './wall.css'"));
});
