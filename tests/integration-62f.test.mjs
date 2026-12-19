import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('account, profile wall, and community CSS prevent 320px file-input overflow and wrap long names', async () => {
  const globals = await read('../app/globals.css');
  const wall = await read('../app/wall.css');
  const account = await read('../app/account/page.tsx');

  assert.match(globals, /\.profile-media-picker\{[^}]*min-width:0;max-width:100%\}/);
  assert.match(globals, /\.profile-media-picker>div\{min-width:0;max-width:100%\}/);
  assert.match(globals, /\.profile-upload input\[type="file"\]\{padding-inline:8px;font-size:\.86rem\}/);
  assert.match(globals, /\.auth-form,\.auth-form label\{[^}]*min-width:0;max-width:100%\}/);
  assert.match(globals, /\.member-result,\.friend-row\{[^}]*flex-wrap:wrap/);
  assert.match(wall, /\.wall-media-label input\[type="file"\],\.wall input\[type="file"\]\{width:100%;max-width:100%;min-width:0\}/);
  assert.match(account, /overflowWrap:\s*'anywhere'/);
  assert.doesNotMatch(account, /var\(--dx-line\)/);
});

test('notification mark-read and game leaderboard tab buttons meet mobile touch-target minimums', async () => {
  const globals = await read('../app/globals.css');
  assert.match(globals, /\.notification-actions button\{min-height:40px;/);
  assert.match(globals, /@media\(max-width:620px\)\{\.notification-actions button\{min-height:var\(--control-min\)\}\}/);
  assert.match(globals, /\.game-leaderboard-tabs button\{margin:0;min-height:40px;/);
  assert.match(globals, /@media\(max-width:620px\)\{\.game-leaderboard-tabs button\{min-height:var\(--control-min\)\}\}/);
});
