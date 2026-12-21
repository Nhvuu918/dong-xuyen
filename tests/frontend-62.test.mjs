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

test('Iteration 62B StoreCheckoutForm, /store, /store/wallet, and CoinTransferForm harden idempotency and error handling', () => {
  const checkoutForm = read('components/store-checkout-form.tsx');
  assert.match(checkoutForm, /const STORAGE_KEY = 'dx:store:checkout:v1'/);
  assert.match(checkoutForm, /sessionStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(checkoutForm, /sessionStorage\.setItem\(STORAGE_KEY,/);
  assert.match(
    checkoutForm,
    /if \(status === 'paid' \|\| status === 'key_conflict'\)[\s\S]*?sessionStorage\.removeItem\(STORAGE_KEY\)/,
  );
  assert.match(checkoutForm, /const submittingRef = useRef\(false\)/);
  assert.match(checkoutForm, /if \(submittingRef\.current \|\| !quoted\) return;\s*submittingRef\.current = true;/);

  const storePage = read('app/store/page.tsx');
  assert.doesNotMatch(storePage, /randomUUID/);
  assert.match(storePage, /<StoreCheckoutForm\b/);
  assert.match(storePage, /listId="dx-store-friends"/);

  const walletPage = read('app/store/wallet/page.tsx');
  assert.doesNotMatch(walletPage, /randomUUID/);
  assert.match(walletPage, /\bwallet\.error\b/);
  assert.match(walletPage, /\btransfers\.error\b/);
  assert.match(walletPage, /\bfriendsRes\.error\b/);

  const coinForm = read('components/coin-transfer-form.tsx');
  assert.match(coinForm, /const submittingRef = useRef\(false\)/);
  assert.match(coinForm, /if \(submittingRef\.current\) return;\s*submittingRef\.current = true;/);
  assert.match(
    coinForm,
    /async function submitTransfer\([\s\S]*?await sendStoreCoins\(data\);\s*if \(!outcome \|\| outcome\.status === 'unconfirmed'\) \{\s*setUnconfirmed\(true\);\s*return;/,
  );
  assert.match(
    coinForm,
    /if \(isRedirect\) \{[\s\S]*?if \(!result\) throw error;\s*pendingRef\.current = null;\s*setUnconfirmed\(false\);\s*try \{\s*sessionStorage\.removeItem\(STORAGE_KEY\);/,
  );
  assert.equal(coinForm.match(/sessionStorage\.removeItem\(STORAGE_KEY\)/g)?.length, 1);
  assert.match(coinForm, /const pending = pendingRef\.current \?\? readPending\(\)/);
  assert.match(coinForm, /if \(result === 'sent'\) \{\s*setAmount\(''\);\s*setNote\(''\);/);
});

test('Iteration 62B Wall and Chat components harden reset, focused post errors, draft clearing, and passive listeners', () => {
  const wallMediaInput = read('components/wall-media-input.tsx');
  assert.match(wallMediaInput, /form\.addEventListener\('reset',\s*onReset\)/);
  assert.match(wallMediaInput, /form\.removeEventListener\('reset',\s*onReset\)/);

  const profileWall = read('components/profile-wall.tsx');
  assert.match(profileWall, /const publishKey = /);
  assert.match(profileWall, /<form[\s\S]*?key=\{publishKey\}/);
  assert.match(profileWall, /<WallMediaInput key=\{publishKey\} \/>/);
  assert.match(profileWall, /focusedRes\?\.error/);
  assert.match(profileWall, /\{focusedError && \(/);

  const communityChat = read('components/community-chat.tsx');
  assert.match(communityChat, /const busyRef = useRef\(false\)/);
  assert.match(communityChat, /if \(busyRef\.current \|\| busy\b/);
  assert.match(
    communityChat,
    /if \(!result\.ok\) \{[\s\S]*?return;[\s\S]*?\}[\s\S]*?latestDraftRef\.current\.draft = '';[\s\S]*?latestDraftRef\.current\.pendingMessageId = '';[\s\S]*?latestDraftRef\.current\.reply = '';/,
  );
  assert.match(
    communityChat,
    /action=\{editMessage\}[\s\S]*?if \(bodyField && !bodyField\.value\.trim\(\)\) \{\s*e\.preventDefault\(\);/,
  );

  const communitySync = read('components/community-sync.tsx');
  assert.match(
    communitySync,
    /useEffect\(\(\) => \{\s*const client = communityBrowserClient\(\);/,
  );

  const useReadThrough = read('components/use-read-through.ts');
  assert.match(useReadThrough, /passive:\s*true/);
});

test('Iteration 62B Games and Map harden submittingRef, connectionState, keyboard grid navigation, and geolocation', () => {
  const gameCenter = read('components/game-center.tsx');
  assert.match(gameCenter, /const submittingRef = useRef\(false\)/);
  assert.match(gameCenter, /\bconnectionState\b/);
  assert.match(gameCenter, /\bis-last-move\b/);
  assert.match(gameCenter, /room\.status === 'abandoned'/);
  assert.match(gameCenter, /room\.winner === myRoomSide[\s\S]*?Bạn đã thắng![\s\S]*?Đối thủ đã chiến thắng\./);

  const gomokuCenter = read('components/gomoku-center.tsx');
  assert.match(gomokuCenter, /const submittingRef = useRef\(false\)/);
  assert.match(gomokuCenter, /\bconnectionState\b/);
  for (const arrowKey of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    assert.match(gomokuCenter, new RegExp(`'${arrowKey}'`), `gomoku-center.tsx missing ${arrowKey}`);
  }
  assert.match(gomokuCenter, /role="grid"/);
  assert.match(gomokuCenter, /role="gridcell"/);

  const mapCheckin = read('components/map-checkin.tsx');
  assert.match(mapCheckin, /enableHighAccuracy:\s*true/);
  assert.match(mapCheckin, /navigator\.permissions\?\.query/);
});

test('Iteration 62B Studio loading/subnav/submit upgrades and CSS fixes hold', () => {
  const studioLoading = read('app/studio/loading.tsx');
  assert.match(studioLoading, /role="status"/);
  assert.match(studioLoading, /aria-busy="true"/);

  for (const studioPagePath of [
    'app/studio/community/page.tsx',
    'app/studio/notifications/page.tsx',
    'app/studio/store/page.tsx',
    'app/studio/members/page.tsx',
  ]) {
    const src = read(studioPagePath);
    assert.match(src, /<SubNav\b/, `${studioPagePath} missing <SubNav`);
    assert.match(src, /<SubmitButton\b/, `${studioPagePath} missing <SubmitButton`);
  }

  const workspaceCss = read('app/frontend-workspace.css');
  const closedInlineConfirmMatch = workspaceCss.match(/\.dx-inline-confirm\{([^}]*)\}/);
  assert.ok(closedInlineConfirmMatch, 'closed .dx-inline-confirm rule must exist');
  assert.doesNotMatch(closedInlineConfirmMatch[1], /var\(--danger\)|border:|background:/);
  assert.match(
    workspaceCss,
    /\.dx-inline-confirm\[open\][^}]*border:[^}]*var\(--danger\)[^}]*background:[^}]*var\(--danger\)/,
  );

  const globalsCss = read('app/globals.css');
  assert.match(globalsCss, /\.game-waiting>strong\{[^}]*font-size:clamp\([^)]+\)[^}]*overflow-wrap:anywhere/);
});
