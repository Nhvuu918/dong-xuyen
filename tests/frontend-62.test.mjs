import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  safeCosmeticColor,
  cosmeticAccentStyle,
  cosmeticTypeLabel,
} from '../components/cosmetic-helpers.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('cosmetic-helpers validates hex colors, builds accent style safely, and maps Vietnamese labels', () => {
  assert.equal(safeCosmeticColor({ accent: '#abc' }), '#abc');
  assert.equal(safeCosmeticColor({ accent: '  #1A2b3C  ' }), '#1A2b3C');
  assert.equal(safeCosmeticColor({ color: '#0f0' }, 'color'), '#0f0');

  assert.equal(safeCosmeticColor(null), null);
  assert.equal(safeCosmeticColor(undefined), null);
  assert.equal(safeCosmeticColor({ accent: 123 }), null);
  assert.equal(safeCosmeticColor({ accent: '#12345' }), null);
  assert.equal(safeCosmeticColor({ accent: '#1234567' }), null);
  assert.equal(safeCosmeticColor({ accent: 'red; background: url(https://evil.example)' }), null);
  assert.equal(safeCosmeticColor({ accent: 'rgb(0, 0, 0)' }), null);
  assert.equal(safeCosmeticColor({ accent: 'expression(alert(1))' }), null);

  assert.deepEqual(cosmeticAccentStyle({ accent: '#243F3A' }), {
    '--dx-cosmetic-accent': '#243F3A',
  });
  assert.deepEqual(cosmeticAccentStyle({ color: '#b8d6c3' }), {
    '--dx-cosmetic-accent': '#b8d6c3',
  });
  assert.equal(cosmeticAccentStyle({ accent: 'var(--evil); color: red' }), undefined);
  assert.equal(cosmeticAccentStyle(null), undefined);

  assert.equal(cosmeticTypeLabel('profile_frame'), 'Khung hồ sơ');
  assert.equal(cosmeticTypeLabel('profile_theme'), 'Chủ đề hồ sơ');
  assert.equal(cosmeticTypeLabel('badge'), 'Huy hiệu');
  assert.equal(cosmeticTypeLabel('other'), 'Vật phẩm');
  assert.equal(cosmeticTypeLabel(null), 'Vật phẩm');
  assert.equal(cosmeticTypeLabel(undefined), 'Vật phẩm');
});

test('Iteration 62 shared UI primitives enforce form status, image loading/fallback, and subnav aria-current', () => {
  const submitButton = read('components/submit-button.tsx');
  assert.match(submitButton, /\buseFormStatus\b/);
  assert.match(submitButton, /aria-busy=\{pending \|\| undefined\}/);

  const avatarImage = read('components/avatar-image.tsx');
  assert.match(avatarImage, /\bwidth=\{width\}/);
  assert.match(avatarImage, /\bheight=\{height\}/);
  assert.match(avatarImage, /decoding="async"/);
  assert.match(avatarImage, /onError=\{\(\) => setFailedSrc\(/);

  const subNav = read('components/sub-nav.tsx');
  assert.match(subNav, /aria-current=\{item\.active \? 'page' : undefined\}/);
});

test('Iteration 62 chat history, community chat, and profile media picker preserve UX and safety invariants', () => {
  const chatHistory = read('components/chat-history.tsx');
  assert.match(chatHistory, /searchInput\.current\?\.focus\(\)/);
  assert.match(chatHistory, /onReturnFocus/);
  const fetchEffectMatch = chatHistory.match(
    /useEffect\(\(\)\s*=>\s*\{[\s\S]*?readHistory\([\s\S]*?\},\s*\[([^\]]*)\]\)/,
  );
  assert.ok(fetchEffectMatch, 'chat-history.tsx fetch useEffect must be present');
  assert.doesNotMatch(fetchEffectMatch[1], /\blive\b/);

  const communityChat = read('components/community-chat.tsx');
  assert.match(communityChat, /EDIT_WINDOW_MS\s*=\s*15\s*\*\s*60\s*\*\s*1000/);
  assert.match(communityChat, /name="target_type"\s+value="message"/);
  assert.match(communityChat, /draftTimerRef\.current\s*=\s*setTimeout\(/);

  const mediaPicker = read('components/profile-media-picker.tsx');
  assert.match(mediaPicker, /Xóa ảnh đại diện/);
  assert.match(mediaPicker, /Xóa ảnh bìa/);
});

test('Iteration 62 games, workspace CSS, global error fallback, and wallet invariants hold', () => {
  const gameCenter = read('components/game-center.tsx');
  assert.match(gameCenter, /<form\s+className="game-join-form"/);
  assert.match(gameCenter, /is-winning-cell/);
  assert.match(gameCenter, /disabled=\{!memoryStarted\}/);
  assert.match(gameCenter, /aria-disabled=\{visible \|\| memoryLocked \|\| undefined\}/);
  assert.match(gameCenter, /person\.user_id === userId \? 'is-self' : ''/);

  const gomokuCenter = read('components/gomoku-center.tsx');
  assert.match(gomokuCenter, /is-last-move/);
  assert.match(gomokuCenter, /is-winning-cell/);
  assert.match(gomokuCenter, /largeBoard \? ' is-large' : ''/);
  assert.match(gomokuCenter, /aria-pressed=\{largeBoard\}/);

  const workspaceCss = read('app/frontend-workspace.css');
  assert.match(
    workspaceCss,
    /\.dx-workspace \.tic-cell:disabled,\.dx-workspace \.gomoku-cell:disabled[^}]*opacity:1/,
  );

  const globalError = read('app/global-error.tsx');
  assert.match(globalError, /<style\b/);
  assert.match(globalError, /prefers-color-scheme:dark/);

  const walletPage = read('app/store/wallet/page.tsx');
  assert.doesNotMatch(walletPage, /randomUUID/);
});
