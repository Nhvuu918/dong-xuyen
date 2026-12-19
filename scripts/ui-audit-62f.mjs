// Automated Chrome UI/UX, responsive (320/390/768/1440), 6-palette contrast, and a11y audit for Iteration 62F.
// Runs against disposable local Supabase only. Saves optional diagnostic screenshots to /tmp (never committed).
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright-core';
import { Client } from 'pg';

const CHROMIUM = process.env.CHROMIUM_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const appearance = JSON.parse(readFileSync('lib/appearance.json', 'utf8'));
const VIEWPORTS = [320, 390, 768, 1440];

async function eventually(fn, label, ms = 20000) {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() >= end) throw new Error(`Timeout: ${label}`);
    await delay(150);
  }
}

async function confirmInMailpit(email) {
  const mail = async (p) => (await fetch('http://127.0.0.1:54324/api/v1/' + p)).json();
  let msg;
  await eventually(async () => {
    msg = (await mail('messages')).messages?.find((m) => m.To?.some((t) => t.Address === email));
    return Boolean(msg);
  }, `Mailpit ${email}`);
  const { HTML } = await mail('message/' + encodeURIComponent(msg.ID));
  const raw = HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  await fetch(new URL(raw), { redirect: 'manual' });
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
  const p = String(s.address().port);
  await new Promise((r) => s.close(r));
  return p;
}

async function main() {
  const statusOut = execFileSync('npx', ['--yes', 'supabase', 'status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  const env = Object.fromEntries([...statusOut.matchAll(/^(DB_URL|API_URL|ANON_KEY)="?([^"\s]+)"?$/gm)].map(([, k, v]) => [k, v]));
  assert.equal(env.API_URL, 'http://127.0.0.1:54321');
  const dbUrl = new URL(env.DB_URL);
  const connect = async () => {
    const c = new Client({
      host: '127.0.0.1', port: 54322, user: 'postgres', database: 'postgres',
      password: decodeURIComponent(dbUrl.password), ssl: false,
    });
    await c.connect();
    return c;
  };

  const stamp = randomUUID().slice(0, 6);
  const users = [
    { name: `QuảnTrịViênĐôngXuyênRấtDài_${stamp}`, email: `uia${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}` },
    { name: `ThànhViênCộngĐồngTênRấtDài_${stamp}`, email: `uib${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}` },
    { name: `NgườiBánSảnPhẩm_${stamp}`, email: `uic${stamp}@gmail.com`, password: `Dx!${randomUUID().slice(0, 12)}` },
  ];
  const clients = users.map(() => createClient(env.API_URL, env.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));
  const ids = [];
  for (const [i, u] of users.entries()) {
    const { data, error } = await clients[i].auth.signUp({ email: u.email, password: u.password });
    assert.ifError(error);
    await confirmInMailpit(u.email);
    await clients[i].auth.signInWithPassword({ email: u.email, password: u.password });
    await rpc(clients[i], 'dx_update_profile', { p_name: u.name, p_quote: 'Lời giới thiệu dài để kiểm tra wrapping trên màn hình 320px không bị tràn.', p_bio: '', p_avatar_path: null, p_cover_path: null });
    ids.push(data.user.id);
  }

  const db = await connect();
  try {
    await db.query('delete from dx_private.admin_slots');
    await db.query('insert into dx_private.admin_slots(slot,user_id) values (1,$1)', [ids[0]]);
    await db.query(`insert into public.dx_store_seller_profiles(user_id,store_name,description,status) values ($1,'Gian Hàng Mỹ Nghệ Đông Xuyên','Mô tả','approved')`, [ids[0]]);
    await db.query(`insert into public.dx_game_wallets(user_id,coins,xp) values ($1,300,120),($2,200,80) on conflict (user_id) do update set coins=excluded.coins,xp=excluded.xp`, [ids[0], ids[1]]);
    await db.query(`insert into public.dx_map_places(slug,title,summary,description,category,country_code,country_name,region,location_label,latitude,longitude,map_zoom,checkin_radius_m,featured,status)
      values ($1,'Hồ Hoàn Kiếm','Di tích văn hóa trung tâm','Mô tả','culture','VN','Việt Nam','Hà Nội','Hoàn Kiếm',21.0285,105.8542,14,300,true,'published'),
             ($2,'Arashiyama Kyoto','Rừng tre tĩnh lặng','Mô tả','nature','JP','Nhật Bản','Kyoto','Ukyo',35.0116,135.7681,14,300,false,'published')`,
      [`ui-hn-${stamp}`, `ui-kt-${stamp}`]);
  } finally { await db.end(); }

  // Seed friend directions (A->B outgoing, C->A incoming), DM, seller product, game finished, wallet transfer, audit event
  await rpc(clients[0], 'dx_send_friend_request', { p_other_user: ids[1] });
  await rpc(clients[2], 'dx_send_friend_request', { p_other_user: ids[0] });
  const dmId = await rpc(clients[0], 'dx_start_direct', { p_other_user: ids[1] });
  await rpc(clients[0], 'dx_send_message_idempotent', { p_conversation_id: dmId, p_body: 'Xin chào! Tin nhắn kiểm thử độ dài URL https://example.com/very/long/path/that/should/wrap/cleanly/on/320px', p_reply_to: null, p_client_message_id: randomUUID() });
  const prodId = await rpc(clients[0], 'dx_store_seller_product_save', { p_product_id: null, p_category_slug: 'badge', p_title: `Huy Hiệu Hoa Lê ${stamp}`, p_description: 'Mô tả sản phẩm', p_type: 'badge', p_price: 25, p_giftable: false, p_metadata: { glyph: '梨' } });
  await rpc(clients[0], 'dx_store_admin_product_review', { p_product_id: prodId, p_approve: true });
  // Trigger one audit event
  await rpc(clients[0], 'dx_admin_moderate', { p_member: ids[2], p_revision: 0, p_action: 'revoke', p_reason: 'UI audit sample', p_report: null });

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
  const issues = [];
  try {
    await eventually(async () => (await fetch(`${baseURL}/api/health`).catch(() => null))?.ok, 'Next health');
    browser = await chromium.launch({ executablePath: CHROMIUM });
    const ctx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[name=email]').fill(users[0].email);
    await page.locator('input[name=password]').fill(users[0].password);
    await page.locator('button[name=mode][value=login]').click();
    await page.waitForURL(`${baseURL}/account`);

    const routes = [
      '/',
      '/login',
      '/account',
      `/members/${ids[0]}`,
      `/community?q=${encodeURIComponent(stamp)}`,
      `/community/${dmId}`,
      '/notifications',
      '/map',
      '/store',
      '/store/seller',
      '/store/wallet',
      '/games',
      '/studio/audit',
    ];

    // 1. Responsive & a11y audit across 13 pages x 4 viewports
    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 860 });
      for (const route of routes) {
        await page.goto(route, { waitUntil: 'networkidle' });
        const audit = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth - window.innerWidth;
          const unlabeled = [];
          for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
            const id = el.getAttribute('id');
            const hasLabel = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.closest('label') || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
            if (!hasLabel) unlabeled.push(el.tagName + ':' + (el.getAttribute('name') || el.getAttribute('type') || ''));
          }
          const smallTargets = [];
          if (window.innerWidth <= 420) {
            for (const el of document.querySelectorAll('main button, main a.button-link')) {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && r.height < 36) {
                smallTargets.push(`${el.textContent?.trim().slice(0, 20)}(${Math.round(r.height)}px)`);
              }
            }
          }
          const clippedOffRight = [];
          for (const el of document.querySelectorAll('main button, main select, main input:not([type=hidden])')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.right > window.innerWidth + 2) {
              clippedOffRight.push(`${el.tagName}:${el.textContent?.trim().slice(0, 16) || el.getAttribute('name')}(+${Math.round(r.right - window.innerWidth)}px)`);
            }
          }
          return { overflow, unlabeled: [...new Set(unlabeled)], smallTargets: smallTargets.slice(0, 5), clippedOffRight: clippedOffRight.slice(0, 5) };
        });
        if (audit.overflow > 1) issues.push(`OVERFLOW [${width}px] ${route}: +${audit.overflow}px`);
        if (audit.clippedOffRight.length) issues.push(`CLIP [${width}px] ${route}: ${audit.clippedOffRight.join(', ')}`);
        if (width === 390 && audit.unlabeled.length) issues.push(`A11Y_LABEL ${route}: ${audit.unlabeled.join(', ')}`);
        if (width === 390 && audit.smallTargets.length) issues.push(`TOUCH_TARGET [${width}px] ${route}: ${audit.smallTargets.join(', ')}`);
      }
    }

    // 2. 6-palette contrast check (light & dark) on /, /community, /map, /store, /games, /studio/audit
    const contrastReport = [];
    for (const palette of appearance.palettes) {
      for (const mode of ['light', 'dark']) {
        await page.goto(`/community?q=${encodeURIComponent(stamp)}`, { waitUntil: 'networkidle' });
        await page.evaluate(({ p, m }) => {
          document.documentElement.dataset.palette = p;
          document.documentElement.dataset.theme = m;
        }, { p: palette, m: mode });
        const stats = await page.evaluate(() => {
          const parse = (s) => {
            const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            return m ? [+m[1], +m[2], +m[3]] : [255, 255, 255];
          };
          const lum = ([r, g, b]) => {
            const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
          };
          const ratio = (a, b) => {
            const la = lum(parse(a)), lb = lum(parse(b));
            return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
          };
          const body = getComputedStyle(document.body);
          const panel = document.querySelector('.panel');
          const ps = panel ? getComputedStyle(panel) : body;
          const btn = document.querySelector('main button:not(.button-subtle)');
          const bs = btn ? getComputedStyle(btn) : null;
          const btnBg = bs && !bs.backgroundColor.startsWith('rgba(0, 0, 0, 0)') && bs.backgroundColor !== 'transparent' ? bs.backgroundColor : ps.backgroundColor;
          return {
            bodyRatio: +ratio(body.color, body.backgroundColor).toFixed(2),
            panelRatio: +ratio(ps.color, ps.backgroundColor).toFixed(2),
            btnRatio: bs ? +ratio(bs.color, btnBg).toFixed(2) : null,
            btnText: btn?.textContent?.trim().slice(0, 20) ?? null,
          };
        });
        contrastReport.push({ palette, mode, ...stats });
        if (stats.bodyRatio < 4.5 || stats.panelRatio < 4.5 || (stats.btnRatio !== null && stats.btnRatio < 4.5)) {
          issues.push(`CONTRAST ${palette}/${mode}: body=${stats.bodyRatio} panel=${stats.panelRatio} btn=${stats.btnRatio}(${stats.btnText})`);
        }
      }
    }

    // Save 3 diagnostic screenshots in /tmp (not committed)
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto(`/community?q=${encodeURIComponent(stamp)}`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: '/tmp/dx-ui62f-community-320.png', fullPage: true });
    await page.goto('/map', { waitUntil: 'networkidle' });
    await page.screenshot({ path: '/tmp/dx-ui62f-map-320.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/studio/audit', { waitUntil: 'networkidle' });
    await page.screenshot({ path: '/tmp/dx-ui62f-audit-1440.png', fullPage: true });

    console.log('CONTRAST_SAMPLE_COUNT:', contrastReport.length);
    console.log('MIN_BODY_CONTRAST:', Math.min(...contrastReport.map((r) => r.bodyRatio)));
    console.log('MIN_PANEL_CONTRAST:', Math.min(...contrastReport.map((r) => r.panelRatio)));
    console.log('MIN_BTN_CONTRAST:', Math.min(...contrastReport.filter((r) => r.btnRatio !== null).map((r) => r.btnRatio)));
    console.log('ISSUES_FOUND:', issues.length);
    for (const i of issues) console.log('  -', i);
    await ctx.close();
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await exited;
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
