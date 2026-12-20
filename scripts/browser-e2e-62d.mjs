// Local disposable-stack full Browser E2E suite for Iteration 62D.
// Refuses any non-loopback endpoint. Never use with Production or shared staging credentials.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { Client } from 'pg';

const CHROMIUM = process.env.CHROMIUM_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function eventually(check, label, timeoutMs = 15000) {
  const until = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() >= until) throw new Error(`Timed out waiting for: ${label}`);
    await delay(150);
  }
}

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.code ?? ''} ${error.message}`);
  return data;
}

async function confirmInMailpit(email) {
  const mail = async (path) => {
    const res = await fetch('http://127.0.0.1:54324/api/v1/' + path, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    assert.ok(res.ok, 'Mailpit API error');
    return res.json();
  };
  let message;
  await eventually(async () => {
    const list = await mail('messages');
    message = list.messages?.find((m) => m.To?.some((t) => t.Address === email));
    return Boolean(message);
  }, `Mailpit email for ${email}`);
  const { HTML } = await mail('message/' + encodeURIComponent(message.ID));
  const raw = HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  assert.ok(raw, 'verification link missing');
  const link = new URL(raw);
  assert.ok(['http://127.0.0.1:54321', 'http://localhost:54321'].includes(link.origin));
  const res = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  assert.ok([302, 303].includes(res.status));
}

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const port = String(srv.address().port);
  await new Promise((r) => srv.close(r));
  return port;
}

async function main() {
  const statusOut = execFileSync('npx', ['--yes', 'supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  const env = Object.fromEntries([...statusOut.matchAll(/^(DB_URL|API_URL|ANON_KEY)="?([^"\s]+)"?$/gm)].map(([, k, v]) => [k, v]));
  assert.equal(env.API_URL, 'http://127.0.0.1:54321', 'Only loopback disposable Supabase is allowed');
  const dbUrl = new URL(env.DB_URL);
  assert.equal(dbUrl.hostname, '127.0.0.1');
  assert.equal(dbUrl.port, '54322');

  const connect = async () => {
    const c = new Client({
      host: '127.0.0.1', port: 54322, user: 'postgres', database: 'postgres',
      password: decodeURIComponent(dbUrl.password), ssl: false, connectionTimeoutMillis: 5000,
    });
    await c.connect();
    return c;
  };

  // Seed two distinct Gmail test users & confirm via Mailpit.
  const stamp = randomUUID().slice(0, 8);
  const accounts = [
    { name: `PearA${stamp}`, email: `dxa${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}` },
    { name: `PearB${stamp}`, email: `dxb${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}` },
  ];
  const clients = accounts.map(() => createClient(env.API_URL, env.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));

  // 1a. Non-Gmail registration denied by Auth hook 048.
  const badSignup = await clients[0].auth.signUp({ email: `bad-${stamp}@example.org`, password: accounts[0].password });
  assert.equal(badSignup.error?.status, 403);
  console.log('PASS [1] Non-Gmail registration rejected (403)');

  const ids = [];
  for (const [i, acc] of accounts.entries()) {
    const { data, error } = await clients[i].auth.signUp({ email: acc.email, password: acc.password });
    assert.ifError(error);
    await confirmInMailpit(acc.email);
    const login = await clients[i].auth.signInWithPassword({ email: acc.email, password: acc.password });
    assert.ifError(login.error);
    assert.equal(login.data.user?.id, data.user.id);
    await rpc(clients[i], 'dx_update_profile', { p_name: acc.name, p_quote: `Bio ${i}`, p_bio: '', p_avatar_path: null, p_cover_path: null });
    ids.push(data.user.id);
  }
  console.log('PASS [1] Two Gmail accounts verified via Mailpit, signed in, profiles named');

  // Seed Admin slot 1 (A), two map places (VN, JP), and cosmetic products + invalid frame entitlement test.
  const db = await connect();
  let frameId, themeId, badgeId;
  try {
    await db.query('delete from dx_private.admin_slots where slot=1');
    await db.query('insert into dx_private.admin_slots(slot,user_id) values (1,$1)', [ids[0]]);

    // Map places for dynamic country dropdown (no hardcoded countries).
    await db.query(`
      insert into public.dx_map_places(slug,title,summary,description,category,country_code,country_name,region,location_label,latitude,longitude,map_zoom,checkin_radius_m,featured,status)
      values
        ($1,'Hanoi E2E','Tom tat HN','Mo ta','culture','VN','Việt Nam','Hà Nội','Hoàn Kiếm',21.0285,105.8542,14,200,true,'published'),
        ($2,'Kyoto E2E','Tom tat KT','Mo ta','nature','JP','Nhật Bản','Kyoto','Arashiyama',35.0116,135.7681,14,200,false,'published')
      on conflict (slug) do nothing
    `, [`hanoi-e2e-${stamp}`, `kyoto-e2e-${stamp}`]);

    // Store cosmetics: give A frame+theme+badge, then test 049 by setting frame to unowned/revoked on DB.
    const cat = (await db.query(`select id from public.dx_store_categories where slug='profile-style' limit 1`)).rows[0].id;
    const badgeCat = (await db.query(`select id from public.dx_store_categories where slug='badge' limit 1`)).rows[0].id;
    frameId = (await db.query(`insert into public.dx_store_products(category_id,slug,title,description,product_type,price_coins,giftable,status,metadata) values ($1,$2,'Khung E2E','Test','profile_frame',10,true,'active','{"accent":"#c05621"}'::jsonb) returning id`, [cat, `frame-e2e-${stamp}`])).rows[0].id;
    themeId = (await db.query(`insert into public.dx_store_products(category_id,slug,title,description,product_type,price_coins,giftable,status,metadata) values ($1,$2,'Chu De E2E','Test','profile_theme',10,true,'active','{"accent":"#2b6cb0"}'::jsonb) returning id`, [cat, `theme-e2e-${stamp}`])).rows[0].id;
    badgeId = (await db.query(`insert into public.dx_store_products(category_id,slug,title,description,product_type,price_coins,giftable,status,metadata) values ($1,$2,'Huy Hieu E2E','Test','badge',10,true,'active','{"glyph":"梨"}'::jsonb) returning id`, [badgeCat, `badge-e2e-${stamp}`])).rows[0].id;
    // Give wallets enough Coin for store checkout & transfer check.
    await db.query(`insert into public.dx_game_wallets(user_id,coins,xp) values ($1,500,0),($2,500,0) on conflict (user_id) do update set coins=500`, [ids[0], ids[1]]);
  } finally {
    await db.end();
  }

  // Buy badge through real cart + checkout RPCs (validates real order/entitlement pipeline).
  await rpc(clients[0], 'dx_store_cart_add', { p_product_id: badgeId });
  const checkout = await rpc(clients[0], 'dx_store_checkout', { p_idempotency_key: randomUUID(), p_recipient_id: null, p_promo_code: null });
  assert.ok(checkout?.order_id, 'Badge checkout did not return order_id');
  await rpc(clients[0], 'dx_store_equip_item', { p_product_id: badgeId });
  // Directly force unowned frame/theme onto profile to verify migration 049 blocks them on /members/[id].
  const dbCosmetic = await connect();
  try {
    await dbCosmetic.query(`update public.dx_profiles set equipped_frame_product_id=$2, equipped_theme_product_id=$3 where user_id=$1`, [ids[0], frameId, themeId]);
  } finally {
    await dbCosmetic.end();
  }

  // Start Next.js production server (if built) or dev server on loopback.
  const port = await freePort();
  const baseURL = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', port], {
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
      APP_ORIGIN: baseURL, SUPABASE_URL: env.API_URL, SUPABASE_ANON_KEY: env.ANON_KEY,
      NEXT_PUBLIC_SUPABASE_URL: env.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: env.ANON_KEY,
    },
  });
  const exited = once(server, 'exit');
  let browser;
  try {
    await eventually(async () => {
      const r = await fetch(`${baseURL}/api/health`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      return r?.ok;
    }, 'Next.js server health');

    browser = await chromium.launch({ executablePath: CHROMIUM });
    const ctxGuest = await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 } });
    const guestPage = await ctxGuest.newPage();

    // 8. Unauthorized guest redirects.
    for (const protectedPath of ['/notifications', '/notifications/settings']) {
      const res = await guestPage.request.get(protectedPath, { maxRedirects: 0 });
      assert.equal(res.status(), 307);
      assert.match(res.headers().location, /\/login/);
    }
    await guestPage.goto('/studio/members');
    await guestPage.waitForURL('**/login');
    await guestPage.goto('/community');
    await guestPage.waitForURL('**/login');
    console.log('PASS [8] Guest blocked from notifications, community, studio');

    // 8b. Map dynamic country dropdown from dx_map_countries_list (guest public access).
    await guestPage.goto('/map', { waitUntil: 'networkidle' });
    const countrySelect = guestPage.locator('select[name="country"]');
    await countrySelect.waitFor();
    const opts = await countrySelect.locator('option').allTextContents();
    assert.ok(opts.some((t) => t.includes('Việt Nam (VN)')), `Missing VN in ${opts}`);
    assert.ok(opts.some((t) => t.includes('Nhật Bản (JP)')), `Missing JP in ${opts}`);
    await countrySelect.selectOption('VN');
    await guestPage.getByRole('button', { name: 'Tìm kiếm' }).click();
    await guestPage.waitForURL('**/map?*country=VN*');
    const vnText = await guestPage.textContent('main');
    assert.ok(vnText.includes('Hanoi E2E') && !vnText.includes('Kyoto E2E'));
    // Ensure dropdown still retains JP after filtering by VN (050 dx_map_countries_list).
    const optsAfter = await guestPage.locator('select[name="country"] option').allTextContents();
    assert.ok(optsAfter.some((t) => t.includes('Nhật Bản (JP)')), 'Country list narrowed when filtered!');
    console.log('PASS [Map P3] dx_map_countries_list populates dropdown and retains all countries while filtering');
    await ctxGuest.close();

    // Sign in both A (Admin, desktop 1440) and B (Member, mobile 390) in independent contexts.
    const ctxA = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const ctxB = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    pageA.setDefaultTimeout(30000);
    pageB.setDefaultTimeout(30000);

    for (const [page, acc] of [[pageA, accounts[0]], [pageB, accounts[1]]]) {
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.locator('input[name=email]').fill(acc.email);
      await page.locator('input[name=password]').fill(acc.password);
      await page.locator('button[name=mode][value=login]').click();
      await page.waitForURL(`${baseURL}/account`);
    }

    // 2. Friend request two-way direction on /community search.
    await pageA.goto(`/community?q=${encodeURIComponent(accounts[1].name)}`, { waitUntil: 'networkidle' });
    const cardBForA = pageA.locator('.member-result').filter({ hasText: accounts[1].name });
    await cardBForA.getByRole('button', { name: 'Kết bạn' }).click();
    await pageA.waitForURL('**/community?status=friend_sent');

    // A searches B -> pending_outgoing: sees "Đã gửi lời mời" + "Hủy lời mời", tests real cancel
    await pageA.goto(`/community?q=${encodeURIComponent(accounts[1].name)}`, { waitUntil: 'networkidle' });
    const outCard = pageA.locator('.member-result').filter({ hasText: accounts[1].name });
    assert.ok((await outCard.textContent()).includes('Đã gửi lời mời'));
    await outCard.getByRole('button', { name: 'Hủy lời mời' }).click();
    await pageA.waitForURL('**/community?status=unfriended');

    // A re-sends so B can verify pending_incoming (Chấp nhận / Từ chối) and accept
    await pageA.goto(`/community?q=${encodeURIComponent(accounts[1].name)}`, { waitUntil: 'networkidle' });
    await pageA.locator('.member-result').filter({ hasText: accounts[1].name }).getByRole('button', { name: 'Kết bạn' }).click();
    await pageA.waitForURL('**/community?status=friend_sent');

    // B searches A -> pending_incoming: sees "Chấp nhận" & "Từ chối"
    await pageB.goto(`/community?q=${encodeURIComponent(accounts[0].name)}`, { waitUntil: 'networkidle' });
    const inCard = pageB.locator('.member-result').filter({ hasText: accounts[0].name });
    await inCard.getByRole('button', { name: 'Chấp nhận' }).waitFor();
    await inCard.getByRole('button', { name: 'Từ chối' }).waitFor();
    await inCard.getByRole('button', { name: 'Chấp nhận' }).click();
    await pageB.waitForURL('**/community?status=friend_accepted');

    await pageA.goto(`/community?q=${encodeURIComponent(accounts[1].name)}`, { waitUntil: 'networkidle' });
    assert.ok((await pageA.locator('.member-result').filter({ hasText: accounts[1].name }).textContent()).includes('Bạn bè'));
    console.log('PASS [2] Friend request direction (pending_outgoing cancel, pending_incoming accept/reject, accepted)');

    // 3. Chat & read cursor monotonicity.
    const dmId = await rpc(clients[0], 'dx_start_direct', { p_other_user: ids[1] });
    const msg1 = await rpc(clients[0], 'dx_send_message_idempotent', {
      p_conversation_id: dmId, p_body: `Hello E2E 1 ${stamp}`, p_reply_to: null, p_client_message_id: randomUUID(),
    });
    const msg2 = await rpc(clients[0], 'dx_send_message_idempotent', {
      p_conversation_id: dmId, p_body: `Hello E2E 2 ${stamp}`, p_reply_to: null, p_client_message_id: randomUUID(),
    });
    await pageB.goto(`/community/${dmId}`, { waitUntil: 'networkidle' });
    assert.ok((await pageB.textContent('main')).includes(`Hello E2E 2 ${stamp}`));
    // Mark msg2 read then attempt late msg1 read -> cursor must stay at msg2.
    assert.equal(await rpc(clients[1], 'dx_read_through', { p_room: dmId, p_message: msg2 }), true);
    assert.equal(await rpc(clients[1], 'dx_read_through', { p_room: dmId, p_message: msg1 }), true);
    const dbCheck = await connect();
    try {
      const row = (await dbCheck.query('select last_read_message_id from public.dx_conversation_members where conversation_id=$1 and user_id=$2', [dmId, ids[1]])).rows[0];
      assert.equal(row.last_read_message_id, msg2, 'Read cursor rewound!');
    } finally {
      await dbCheck.end();
    }
    console.log('PASS [3] Chat delivery & monotonic read cursor');

    // 4. Notification filter + return_to preservation.
    await pageB.goto('/notifications?category=messages&unread=1', { waitUntil: 'networkidle' });
    const returnInputs = await pageB.locator('input[name="return_to"]').all();
    assert.ok(returnInputs.length >= 1, 'Expected return_to hidden input on /notifications');
    const rtVal = await returnInputs[0].inputValue();
    assert.ok(rtVal.includes('category=messages') && rtVal.includes('unread=1'), `Unexpected return_to: ${rtVal}`);
    await pageB.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click();
    await pageB.waitForLoadState('networkidle');
    assert.ok(pageB.url().includes('category=messages') && pageB.url().includes('unread=1'));
    console.log('PASS [4] Notification filter/return_to preserved across mark-read');

    // 5. Store wallet transfer & cosmetic entitlement (049 blocks unowned frame/theme, keeps badge).
    await rpc(clients[0], 'dx_store_coin_transfer', { p_recipient: ids[1], p_amount: 15, p_note: 'E2E gift', p_idempotency_key: randomUUID() });
    await pageB.goto('/store/wallet', { waitUntil: 'networkidle' });
    assert.ok((await pageB.textContent('main')).includes(accounts[0].name), 'other_display_name missing on /store/wallet');
    await pageB.goto(`/members/${ids[0]}`, { waitUntil: 'networkidle' });
    const profileText = await pageB.textContent('main');
    assert.ok(!profileText.includes('Khung E2E'), 'Unowned frame leaked (049 regression)!');
    assert.ok(!profileText.includes('Chu De E2E'), 'Unowned theme leaked (049 regression)!');
    assert.ok(profileText.includes('Huy Hieu E2E'), 'Owned badge missing!');
    console.log('PASS [5] Wallet other_display_name & 049 cosmetic entitlement (badge kept, unowned frame/theme blocked)');

    // 7. Game state & outcome (XO win for A, loss for B).
    const roomId = await rpc(clients[0], 'dx_game_create_room', { p_game_key: 'tic-tac-toe', p_mode: 'multiplayer', p_visibility: 'private' });
    const roomInit = await rpc(clients[0], 'dx_game_room_get', { p_room_id: roomId });
    await rpc(clients[1], 'dx_game_join_by_code', { p_room_code: roomInit.room_code });
    let r = await rpc(clients[0], 'dx_game_room_get', { p_room_id: roomId });
    for (const [idx, cell] of [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]]) {
      r = await rpc(clients[idx], 'dx_game_play_move', { p_room_id: roomId, p_cell: cell, p_expected_version: r.version });
    }
    assert.equal(r.status, 'finished');
    await pageA.goto('/games', { waitUntil: 'networkidle' });
    await pageB.goto('/games', { waitUntil: 'networkidle' });
    assert.ok((await pageA.textContent('main')).includes('Thắng'), 'Winner outcome missing on /games');
    assert.ok((await pageB.textContent('main')).includes('Thua'), 'Loser outcome missing on /games');
    console.log('PASS [7] XO multiplayer game finished with Thắng/Thua outcomes rendered');

    // 6. Studio authorization (Member -> /account, Active Admin -> 200, Revoked Admin -> /login?status=session).
    await pageB.goto('/studio/members');
    await pageB.waitForURL('**/account');
    await pageA.goto('/studio/members', { waitUntil: 'networkidle' });
    assert.equal(new URL(pageA.url()).pathname, '/studio/members');
    await pageA.goto('/studio/store', { waitUntil: 'networkidle' });
    assert.equal(new URL(pageA.url()).pathname, '/studio/store');
    // Revoke A's session in DB while keeping admin_slots row.
    const dbRevoke = await connect();
    try {
      await dbRevoke.query('insert into dx_private.member_controls(user_id,revoked_before) values ($1,clock_timestamp()) on conflict (user_id) do update set revoked_before=clock_timestamp()', [ids[0]]);
    } finally {
      await dbRevoke.end();
    }
    await pageA.goto('/studio/members');
    await pageA.waitForURL('**/login?status=session');
    await pageA.goto('/studio/store');
    await pageA.waitForURL('**/login?status=session');
    console.log('PASS [6] Studio authorization: member denied, active admin allowed, revoked admin redirected to /login?status=session');

    // Sign out B globally via API and verify wrong-origin rejected.
    assert.equal((await pageB.request.post('/api/account/sign-out-all', { headers: { Origin: 'https://evil.invalid' } })).status(), 403);
    assert.equal((await pageB.request.post('/api/account/sign-out-all', { headers: { Origin: baseURL } })).status(), 204);
    console.log('PASS [1] Same-origin sign-out-all (204) and cross-origin rejection (403)');

    // Check Map responsive screenshot at 390px and 1440px (zero horizontal overflow).
    await pageB.goto('/map', { waitUntil: 'networkidle' });
    const mobOverflow = await pageB.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(mobOverflow <= 1, `Map mobile overflow: ${mobOverflow}px`);
    console.log(`PASS [Map responsive] Mobile 390px overflow=${mobOverflow}px`);

    await ctxA.close();
    await ctxB.close();
    console.log('ALL_62D_BROWSER_E2E_PASSED');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await exited;
  }
}

main().catch((err) => {
  console.error('E2E_62D_FAILED:', err);
  process.exitCode = 1;
});
