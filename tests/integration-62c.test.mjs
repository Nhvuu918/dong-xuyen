import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('markReadThrough validates active session without redirect loops and caps client retries', async () => {
  const actions = await read('../app/community/actions.ts');
  const hook = await read('../components/use-read-through.ts');
  const match = actions.match(/export async function markReadThrough[\s\S]*?^\}/m);
  assert.ok(match, 'markReadThrough must exist');
  const body = match[0];
  assert.match(body, /authClient\(true\)/);
  assert.match(body, /user\?\.id !== viewer \|\| !user\.email_confirmed_at\) return false;/);
  assert.match(body, /rpc\('dx_session_active'\)/);
  assert.match(body, /session\.error \|\| session\.data !== true\) return false;/);
  assert.doesNotMatch(body, /redirect\(/);
  assert.match(hook, /const target=`\$\{room\}:\$\{last \?\? ''\}`;/);
  assert.match(hook, /const maxFailures=3;/);
  assert.match(hook, /failures<maxFailures/);
});

test('notifications page passes safe return_to to mark-read forms so failures preserve filters and cursor', async () => {
  const page = await read('../app/notifications/page.tsx');
  assert.match(page, /const currentReturnTo = currentQuery \? `\/notifications\?\$\{currentQuery\}` : '\/notifications';/);
  const matches = page.match(/name="return_to" value=\{currentReturnTo\}/g) ?? [];
  assert.equal(matches.length, 2, 'both markAllNotificationsRead and markNotificationRead must pass return_to');
});

test('community search distinguishes incoming and outgoing friend requests using relationship_status', async () => {
  const page = await read('../app/community/page.tsx');
  assert.match(page, /m\.relationship_status \?\? m\.friend_status/);
  assert.match(page, /relation === 'pending_incoming'/);
  assert.match(page, /relation === 'pending_outgoing'/);
  assert.match(page, /Chấp nhận/);
  assert.match(page, /Từ chối/);
  assert.match(page, /Hủy lời mời/);
  assert.match(page, /n\.avatar_path/);
  assert.match(page, /b\.avatar_path/);
});

test('map actions preserve inactive session redirect status and check admin RPC errors', async () => {
  const actions = await read('../app/map/actions.ts');
  assert.match(actions, /async function requireActiveClient\(\)/);
  assert.match(actions, /redirect\('\/login\?status=session'\)/);
  assert.doesNotMatch(actions, /activeClient\(\)\.catch\(\(\) => redirect\('\/login'\)\)/);
  assert.match(actions, /const \{ data: admin, error: adminError \} = await client\.rpc\('dx_is_admin'\);/);
  assert.match(actions, /if \(adminError \|\| admin !== true\) redirect\('\/account'\);/);
});

test('store and game UI consume migration 050 fields and classified move errors', async () => {
  const seller = await read('../app/store/seller/page.tsx');
  assert.match(seller, /p\.category_slug \|\| defaultCategorySlug\(p\.product_type\)/);
  assert.match(seller, /String\(p\.giftable !== false\)/);

  const wallet = await read('../app/store/wallet/page.tsx');
  assert.match(wallet, /t\.other_display_name/);

  const orders = await read('../app/store/orders/page.tsx');
  assert.match(orders, /detail\.recipient_display_name/);

  const store = await read('../app/store/page.tsx');
  assert.match(store, /product\.seller_id && product\.seller_id === userId/);

  for (const path of ['../components/game-center.tsx', '../components/gomoku-center.tsx']) {
    const src = await read(path);
    assert.match(src, /item\.outcome === 'win'/);
    assert.match(src, /item\.outcome === 'loss'/);
    assert.match(src, /result\.error === 'auth'/);
    assert.match(src, /permission_denied/);
    assert.match(src, /inactive:/);
    assert.match(src, /finished:/);
  }
});
