import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clearPrivateClientState, SESSION_ENDED_EVENT } from '../lib/client-privacy.ts';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
    snapshot() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('clearPrivateClientState clears private keys and preserves public appearance', () => {
  const session = memoryStorage({
    'dx:coin-transfer:pending:v1': '{"key":"abc"}',
    'dx:store:checkout:v1': '{"key":"def"}',
    'dx.chat.draft.tab.v1': 'tab-1',
    'other-public-session': 'keep',
  });
  const local = memoryStorage({
    'dx.chat.draft.v1.userA.room1.tab1': 'secret draft',
    'dx.chat.paper.v1.userA.room1': 'pear',
    'dong-xuyen.appearance.v1': '{"palette":"pear","mode":"dark","font":"sans"}',
  });

  clearPrivateClientState(session, local);

  assert.deepEqual(session.snapshot(), { 'other-public-session': 'keep' });
  assert.deepEqual(local.snapshot(), {
    'dong-xuyen.appearance.v1': '{"palette":"pear","mode":"dark","font":"sans"}',
  });
  assert.equal(SESSION_ENDED_EVENT, 'dx:session-ended');
});

test('SignOutAllControl satisfies BACKEND_HANDOVER_62A contract without calling response.json on 204', () => {
  const src = readFileSync('components/sign-out-all-button.tsx', 'utf8');
  assert.match(src, /fetch\('\/api\/account\/sign-out-all'/);
  assert.match(src, /method:\s*'POST'/);
  assert.match(src, /credentials:\s*'same-origin'/);
  assert.match(src, /response\.status === 204/);
  assert.doesNotMatch(src, /response\.json\s*\(/);
  assert.match(src, /response\.status === 401/);
  assert.match(src, /response\.status === 403/);
  assert.match(src, /response\.status === 503/);
  assert.match(src, /setNeedsSessionCheck\(true\)/);
  assert.match(src, /className="dx-inline-confirm"/);
  assert.match(src, /notifySessionEnded\(\)/);
  assert.match(src, /removeAllChannels\(\)/);
});

test('Account page preserves local logout and wires SignOutAllControl and inactive session cleanup', () => {
  const src = readFileSync('app/account/page.tsx', 'utf8');
  assert.match(src, /action=\{logout\}/);
  assert.match(src, /<SignOutAllControl\s*\/>/);
  assert.match(src, /!session\.error && session\.data === false && <ClearPrivateStateOnMount\s*\/>/);
});

test('Realtime sync and game polling stop cleanly when session ends or expires', () => {
  const sync = readFileSync('components/community-sync.tsx', 'utf8');
  assert.match(sync, /SESSION_ENDED_EVENT/);
  assert.match(sync, /removeAllChannels\(\)/);

  const xo = readFileSync('components/game-center.tsx', 'utf8');
  assert.match(xo, /result\.error === 'auth'[\s\S]{0,60}window\.clearInterval\(timer\)/);

  const gomoku = readFileSync('components/gomoku-center.tsx', 'utf8');
  assert.match(gomoku, /result\.error === 'auth'[\s\S]{0,60}window\.clearInterval\(timer\)/);
});

test('a blocked sessionStorage getter cannot stop private draft cleanup or the session-ended event', async t => {
  const { notifySessionEnded } = await import('../lib/client-privacy.ts');
  const localStorage = memoryStorage({ 'dx.chat.draft.v1.private': 'draft', theme: 'jade' });
  const events = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });
  globalThis.window = {
    get sessionStorage() { throw new DOMException('Blocked', 'SecurityError'); },
    localStorage, dispatchEvent: event => events.push(event.type),
  };
  notifySessionEnded();
  assert.deepEqual(localStorage.snapshot(), { theme: 'jade' });
  assert.deepEqual(events, [SESSION_ENDED_EVENT]);
});

test('profile upload accepts only a matching media path and preview for the current account', async () => {
  const { profileUploadResult } = await import('../lib/upload-feedback.ts');
  const user = '10000000-0000-4000-8000-000000000001';
  const path = user + '/10000000-0000-4000-8000-000000000002.webp';
  const publicUrl = 'https://example.invalid/storage/v1/object/public/dx-member-media/' + path;
  assert.deepEqual(profileUploadResult({ path, publicUrl }, user), { path, publicUrl });
  for (const result of [null, {}, { path }, { publicUrl }, { path, publicUrl: 'invalid' },
    { path, publicUrl: publicUrl + '.jpg' }, { path, publicUrl: publicUrl.replace('https:', 'data:') }]) {
    assert.equal(profileUploadResult(result, user), null);
  }
  assert.equal(profileUploadResult({ path, publicUrl }, '10000000-0000-4000-8000-000000000003'), null);
});
