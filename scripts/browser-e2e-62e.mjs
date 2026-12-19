// Iteration 62E extended local E2E + RPC security integration suite.
// Strictly loopback disposable Supabase only (127.0.0.1:54321 / 54322). Never use with Production or staging.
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

async function confirmInMailpit(email) {
  const mail = async (p) => {
    const r = await fetch('http://127.0.0.1:54324/api/v1/' + p, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    assert.ok(r.ok);
    return r.json();
  };
  let msg;
  await eventually(async () => {
    msg = (await mail('messages')).messages?.find((m) => m.To?.some((t) => t.Address === email));
    return Boolean(msg);
  }, `Mailpit email for ${email}`);
  const { HTML } = await mail('message/' + encodeURIComponent(msg.ID));
  const raw = HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  const link = new URL(raw);
  assert.ok(['http://127.0.0.1:54321', 'http://localhost:54321'].includes(link.origin));
  const res = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  assert.ok([302, 303].includes(res.status));
}

async function rpc(c, name, args) {
  const { data, error } = await c.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.code} ${error.message}`);
  return data;
}

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = String(s.address().port);
  await new Promise((r) => s.close(r));
  return port;
}

async function main() {
  const statusOut = execFileSync('npx', ['--yes', 'supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  const env = Object.fromEntries([...statusOut.matchAll(/^(DB_URL|API_URL|ANON_KEY|SERVICE_ROLE_KEY)="?([^"\s]+)"?$/gm)].map(([, k, v]) => [k, v]));
  assert.equal(env.API_URL, 'http://127.0.0.1:54321');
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

  // 4 distinct accounts: Admin1, Admin2, Member(Seller2/Buyer), Outsider(Game unauthorized participant)
  const stamp = randomUUID().slice(0, 8);
  const users = ['a1', 'a2', 'm1', 'o1'].map((tag) => ({
    tag, name: `U${tag}${stamp}`, email: `dx${tag}${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}`,
  }));
  const clients = users.map(() => createClient(env.API_URL, env.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));
  const ids = [];
  for (const [i, u] of users.entries()) {
    const { data, error } = await clients[i].auth.signUp({ email: u.email, password: u.password });
    assert.ifError(error);
    await confirmInMailpit(u.email);
    const login = await clients[i].auth.signInWithPassword({ email: u.email, password: u.password });
    assert.ifError(login.error);
    await rpc(clients[i], 'dx_update_profile', { p_name: u.name, p_quote: '', p_bio: '', p_avatar_path: null, p_cover_path: null });
    ids.push(data.user.id);
  }

  // Provision 2 equal Admin seats (a1, a2), map place + event, approved sellers (m1, o1), coin balances.
  const db = await connect();
  let placeId, placeSlug, eventId;
  try {
    await db.query('delete from dx_private.admin_slots');
    await db.query('insert into dx_private.admin_slots(slot,user_id) values (1,$1),(2,$2)', [ids[0], ids[1]]);
    placeSlug = `e2e-place-${stamp}`;
    placeId = (await db.query(`
      insert into public.dx_map_places(slug,title,summary,description,category,country_code,country_name,region,location_label,latitude,longitude,map_zoom,checkin_radius_m,featured,status)
      values ($1,'E2E Temple','Summary','Desc','culture','VN','Việt Nam','HN','Hoàn Kiếm',21.0285,105.8542,14,500,true,'published') returning id
    `, [placeSlug])).rows[0].id;
    eventId = (await db.query(`
      insert into public.dx_map_events(place_id,slug,title,summary,starts_at,ends_at,capacity,status)
      values ($1,$2,'E2E Meetup','Desc',now()+interval '1 day',now()+interval '2 days',5,'published') returning id
    `, [placeId, `e2e-ev-${stamp}`])).rows[0].id;
    await db.query(`insert into public.dx_store_seller_profiles(user_id,store_name,description,status) values ($1,'Shop M1','D1','approved'),($2,'Shop O1','D2','approved')`, [ids[2], ids[3]]);
    await db.query(`insert into public.dx_game_wallets(user_id,coins,xp) values ($1,100,0),($2,5,0),($3,50,0) on conflict (user_id) do update set coins=excluded.coins`, [ids[2], ids[3], ids[0]]);
  } finally {
    await db.end();
  }

  // --- API/RPC INTEGRATION TESTS ---
  // [Map] Check-in success, outside radius, and RSVP
  const outRes = await rpc(clients[2], 'dx_map_checkin', { p_place_id: placeId, p_latitude: 10.0, p_longitude: 106.0, p_idempotency_key: randomUUID() });
  assert.equal(outRes.status, 'outside_radius');
  const inKey = randomUUID();
  const inRes = await rpc(clients[2], 'dx_map_checkin', { p_place_id: placeId, p_latitude: 21.0285, p_longitude: 105.8542, p_idempotency_key: inKey });
  assert.equal(inRes.status, 'checked_in');
  const dupRes = await rpc(clients[2], 'dx_map_checkin', { p_place_id: placeId, p_latitude: 21.0285, p_longitude: 105.8542, p_idempotency_key: inKey });
  assert.equal(dupRes.status, 'already_processed');
  await rpc(clients[2], 'dx_map_event_rsvp', { p_event_id: eventId, p_going: true });
  console.log('PASS [RPC Map] Check-in inside/outside/idempotent + RSVP');

  // [Store] Seller create/edit, cross-seller oracle closure (051), insufficient coins, double checkout idempotency
  const prodId = await rpc(clients[2], 'dx_store_seller_product_save', {
    p_product_id: null, p_category_slug: 'badge', p_title: `Badge ${stamp}`, p_description: 'Nice', p_type: 'badge', p_price: 20, p_giftable: false, p_metadata: { glyph: '梨' },
  });
  await rpc(clients[0], 'dx_store_admin_product_review', { p_product_id: prodId, p_approve: true });
  // Buyer (a1) buys prodId with double-checkout same key
  await rpc(clients[0], 'dx_store_cart_add', { p_product_id: prodId });
  const ckKey = randomUUID();
  const [ck1, ck2] = await Promise.all([
    clients[0].rpc('dx_store_checkout', { p_idempotency_key: ckKey, p_recipient_id: null, p_promo_code: null }),
    clients[0].rpc('dx_store_checkout', { p_idempotency_key: ckKey, p_recipient_id: null, p_promo_code: null }),
  ]);
  assert.ifError(ck1.error);
  assert.ifError(ck2.error);
  assert.equal(ck1.data.order_id, ck2.data.order_id);
  assert.ok(ck1.data.idempotent !== ck2.data.idempotent, 'Exactly one concurrent checkout must be idempotent');
  // o1 only has 5 coins -> insufficient coins
  await rpc(clients[3], 'dx_store_cart_add', { p_product_id: prodId });
  const lowCk = await clients[3].rpc('dx_store_checkout', { p_idempotency_key: randomUUID(), p_recipient_id: null, p_promo_code: null });
  assert.equal(lowCk.error?.message, 'insufficient coins');
  // o1 (seller 2) attempts to hijack m1's SOLD product with a DIFFERENT type -> must return 42501 (NOT 22023 oracle!)
  const hijack = await clients[3].rpc('dx_store_seller_product_save', {
    p_product_id: prodId, p_category_slug: 'badge', p_title: 'Hijack', p_description: 'X', p_type: 'gift', p_price: 10, p_giftable: true, p_metadata: {},
  });
  assert.equal(hijack.error?.code, '42501', `Expected 42501, got ${hijack.error?.code} ${hijack.error?.message}`);
  console.log('PASS [RPC Store] Seller save, double checkout idempotency, insufficient coins, 051 cross-seller oracle closed (42501)');

  // [Community Wall] Publish, edit, ownership denial, report, Admin2 moderation + Audit trail
  const postId = await rpc(clients[2], 'dx_wall_write', { p_action: 'publish', p_post: null, p_comment: null, p_body: `Wall E2E ${stamp}`, p_value: 'members', p_revision: null, p_media: null });
  const badEdit = await clients[3].rpc('dx_wall_write', { p_action: 'edit', p_post: postId, p_comment: null, p_body: 'Evil edit', p_value: 'members', p_revision: 1, p_media: null });
  assert.ok(badEdit.error, 'Non-owner edited wall post!');
  const reportId = await rpc(clients[3], 'dx_wall_report', { p_target_type: 'post', p_post: postId, p_comment: null, p_reason: 'spam', p_details: 'E2E moderation test' });
  assert.ok(reportId);
  await rpc(clients[1], 'dx_admin_moderate_wall_report', { p_report: reportId, p_decision: 'hide_content' });
  const auditRows = await rpc(clients[0], 'dx_admin_audit_list', { p_before_id: null, p_limit: 10 });
  assert.ok(Array.isArray(auditRows) && auditRows.length >= 1, 'Admin audit trail missing moderation event');
  console.log('PASS [RPC Wall & Audit] Publish, non-owner edit denied, report, Admin 2 moderation, Admin 1 reads audit');

  // [Games] Move concurrency (40001 stale), invalid move (22023), unauthorized participant (42501), finished game (55000)
  const gRoom = await rpc(clients[2], 'dx_game_create_room', { p_game_key: 'tic-tac-toe', p_mode: 'multiplayer', p_visibility: 'private' });
  const gMeta = await rpc(clients[2], 'dx_game_room_get', { p_room_id: gRoom });
  await rpc(clients[3], 'dx_game_join_by_code', { p_room_code: gMeta.room_code });
  const gActive = await rpc(clients[2], 'dx_game_room_get', { p_room_id: gRoom });
  const unauthMove = await clients[0].rpc('dx_game_play_move', { p_room_id: gRoom, p_cell: 0, p_expected_version: gActive.version });
  assert.equal(unauthMove.error?.code, '42501');
  const [mv1, mv2] = await Promise.all([
    clients[2].rpc('dx_game_play_move', { p_room_id: gRoom, p_cell: 0, p_expected_version: gActive.version }),
    clients[2].rpc('dx_game_play_move', { p_room_id: gRoom, p_cell: 1, p_expected_version: gActive.version }),
  ]);
  const okCount = [mv1, mv2].filter((m) => !m.error).length;
  const staleCount = [mv1, mv2].filter((m) => m.error?.code === '40001').length;
  assert.equal(okCount, 1);
  assert.equal(staleCount, 1);
  let cur = mv1.error ? mv2.data : mv1.data;
  const firstCell = cur.board.findIndex((x) => x === 'X');
  // Occupied / invalid cell
  const badMove = await clients[3].rpc('dx_game_play_move', { p_room_id: gRoom, p_cell: firstCell, p_expected_version: cur.version });
  assert.equal(badMove.error?.code, '22023');
  // Finish game (X wins row/col depending on firstCell)
  const seq = firstCell === 0 ? [[3, 3], [2, 1], [3, 4], [2, 2]] : [[3, 3], [2, 0], [3, 4], [2, 2]];
  for (const [idx, cell] of seq) cur = await rpc(clients[idx], 'dx_game_play_move', { p_room_id: gRoom, p_cell: cell, p_expected_version: cur.version });
  assert.equal(cur.status, 'finished');
  const finMove = await clients[3].rpc('dx_game_play_move', { p_room_id: gRoom, p_cell: 8, p_expected_version: cur.version });
  assert.equal(finMove.error?.code, '55000');
  console.log('PASS [RPC Games] Unauthorized (42501), concurrent stale (40001), invalid cell (22023), finished (55000)');

  // --- BROWSER E2E TESTS ---
  const port = await freePort();
  const baseURL = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', port], {
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
      APP_ORIGIN: baseURL, SUPABASE_URL: env.API_URL, SUPABASE_ANON_KEY: env.ANON_KEY,
      NEXT_PUBLIC_SUPABASE_URL: env.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: env.ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
    },
  });
  const exited = once(server, 'exit');
  let browser;
  try {
    await eventually(async () => (await fetch(`${baseURL}/api/health`).catch(() => null))?.ok, 'Next dev health');
    browser = await chromium.launch({ executablePath: CHROMIUM });

    const signIn = async (u, width = 1440) => {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 880 } });
      const page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.locator('input[name=email]').fill(u.email);
      await page.locator('input[name=password]').fill(u.password);
      await page.locator('button[name=mode][value=login]').click();
      await page.waitForURL(`${baseURL}/account`);
      return { ctx, page };
    };

    const a1 = await signIn(users[0]);
    const a2 = await signIn(users[1]);
    const m1 = await signIn(users[2], 390);

    // Wrong declared MIME rejected (413), spoofed PNG header with SVG bytes rejected (415), valid PNG accepted (201)
    const badMime = await m1.page.request.post('/api/profile/media', {
      headers: { Origin: baseURL },
      multipart: { file: { name: 'evil.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') } },
    });
    assert.equal(badMime.status(), 413);
    const spoofedPng = await m1.page.request.post('/api/profile/media', {
      headers: { Origin: baseURL },
      multipart: { file: { name: 'spoof.png', mimeType: 'image/png', buffer: Buffer.from('<svg></svg>') } },
    });
    assert.equal(spoofedPng.status(), 415);
    const png1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const goodUpload = await m1.page.request.post('/api/profile/media', {
      headers: { Origin: baseURL },
      multipart: { file: { name: 'ok.png', mimeType: 'image/png', buffer: png1x1 } },
    });
    assert.equal(goodUpload.status(), 201, `Expected 201 for valid PNG upload, got ${goodUpload.status()}`);
    console.log('PASS [Browser API] SVG MIME (413), spoofed PNG magic-bytes (415), valid PNG (201)');

    // Seller page shows migration 050 category_slug=badge & giftable=false defaults
    await m1.page.goto('/store/seller', { waitUntil: 'networkidle' });
    await m1.page.locator('details summary', { hasText: 'Chỉnh sửa' }).first().click();
    assert.equal(await m1.page.locator('details select[name="category_slug"]').first().inputValue(), 'badge');
    assert.equal(await m1.page.locator('details select[name="giftable"]').first().inputValue(), 'false');
    console.log('PASS [Browser Store] Seller edit preserves category_slug=badge & giftable=false');

    // Both Admin seats view Studio & Audit trail; Member denied
    await m1.page.goto('/studio/audit');
    await m1.page.waitForURL('**/account');
    for (const [label, sess] of [['Admin1', a1], ['Admin2', a2]]) {
      await sess.page.goto('/studio/audit', { waitUntil: 'networkidle' });
      assert.equal(new URL(sess.page.url()).pathname, '/studio/audit');
      await sess.page.goto('/studio/community', { waitUntil: 'networkidle' });
      assert.equal(new URL(sess.page.url()).pathname, '/studio/community');
      console.log(`PASS [Browser Studio] ${label} accesses /studio/audit and /studio/community`);
    }

    // Revoke m1 session -> /map/[slug] & /community redirect/block cleanly
    await rpc(clients[0], 'dx_admin_moderate', { p_member: ids[2], p_revision: 0, p_action: 'revoke', p_reason: 'E2E 62E', p_report: null });
    await m1.page.goto('/community');
    await m1.page.waitForURL('**/login?status=session');
    const revokedMap = await clients[2].rpc('dx_map_checkin', { p_place_id: placeId, p_latitude: 21.0285, p_longitude: 105.8542, p_idempotency_key: randomUUID() });
    assert.equal(revokedMap.error?.code, '42501');
    console.log('PASS [Browser & RPC] Revoked session denied on /community and dx_map_checkin (42501)');

    // Equal Admin protection: Admin1 cannot moderate Admin2 (42501 protected)
    const selfMod = await clients[0].rpc('dx_admin_moderate', { p_member: ids[1], p_revision: 0, p_action: 'revoke', p_reason: 'Peer admin test', p_report: null });
    assert.equal(selfMod.error?.code, '42501');
    // Revoke Admin2 session directly in DB while keeping slot 2
    const dbRev = await connect();
    try {
      await dbRev.query('insert into dx_private.member_controls(user_id,revoked_before) values ($1,clock_timestamp()) on conflict (user_id) do update set revoked_before=clock_timestamp()', [ids[1]]);
    } finally {
      await dbRev.end();
    }
    await a2.page.goto('/studio/audit');
    await a2.page.waitForURL('**/login?status=session');
    console.log('PASS [Browser Studio] Equal Admin protected (42501) & revoked Admin2 redirected to /login?status=session');

    await Promise.all([a1.ctx.close(), a2.ctx.close(), m1.ctx.close()]);
    console.log('ALL_62E_E2E_PASSED');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await exited;
  }
}

main().catch((err) => {
  console.error('E2E_62E_FAILED:', err);
  process.exitCode = 1;
});
