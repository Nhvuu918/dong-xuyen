import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const paths = new Map([
  ['/notifications', 'Trung tâm thông báo'],
  ['/notifications/settings', 'Cài đặt thông báo'],
]);

async function checkRedirect(page, destination) {
  for (const path of paths.keys()) {
    const response = await page.request.get(path + '?filter=test', { maxRedirects: 0 });
    assert.equal(response.status(), 307);
    const target = new URL(response.headers().location, response.url());
    const expected = new URL(destination, response.url());
    // NextURL canonicalizes IPv4 loopback to localhost. Keep the exact scheme, port, path and query.
    if (expected.hostname === '127.0.0.1' && target.hostname === 'localhost') target.hostname = expected.hostname;
    assert.equal(target.href, expected.href);
    assert.match(response.headers()['cache-control'], /no-store/);
  }
}

async function checkNotifications(page) {
  for (const [path, heading] of paths) {
    const response = await page.goto(path);
    assert.equal(response.status(), 200);
    assert.equal(new URL(page.url()).pathname, path);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
}

// Bind Next to loopback and pass only the public Supabase pair. Do not inherit staging secrets.
export async function testAccounts({ api, anon, accounts, afterLogin, afterSignOut }) {
  assert.equal(accounts.length, 2);
  assert.notEqual(accounts[0].email.toLowerCase(), accounts[1].email.toLowerCase());
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = String(probe.address().port);
  await new Promise(resolve => probe.close(resolve));
  const baseURL = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', port], {
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
      APP_ORIGIN: baseURL, SUPABASE_URL: api, SUPABASE_ANON_KEY: anon,
      NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
      ...(process.env.DX_ALLOW_PERMANENT_DELETE === 'true' && api === 'http://127.0.0.1:54321'
        ? { DX_ALLOW_PERMANENT_DELETE: 'true' } : {}),
    },
  });
  const exited = once(server, 'exit');
  let browser;
  try {
    console.log('Starting local Next server and Chromium');
    const until = Date.now() + 90000;
    while (true) {
      const response = await fetch(baseURL + '/api/health', { signal: AbortSignal.timeout(15000) }).catch(() => null);
      if (response?.ok && (await response.json()).service === 'dong-xuyen') break;
      assert.ok(server.exitCode === null && Date.now() < until);
      await delay(500);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
      env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    const pages = [];
    const members = new Set();
    for (const { email, password } of accounts) {
      const context = await browser.newContext({ baseURL, viewport: { width: pages.length ? 390 : 1440, height: 880 } });
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      pages.push(page);
      await checkRedirect(page, '/login');
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.locator('input[name=email]').fill(email);
      await page.locator('input[name=password]').fill(password);
      await page.locator('button[name=mode][value=login]').click();
      await page.waitForURL(baseURL + '/account');
      members.add(await page.locator('a[href^="/members/"]').first().getAttribute('href'));
      await checkNotifications(page);
      console.log('PASS guest redirect, browser sign-in and both notification pages for account', pages.length);
    }
    assert.equal(members.size, 2);
    if (afterLogin) {
      const path = '/api/account/sign-out-all';
      const post = (page, origin) => page.request.post(path, { headers: { Origin: origin } });
      assert.equal((await post(pages[0], 'https://wrong.invalid')).status(), 403);
      await afterLogin(pages[1],pages[0]);
      await checkRedirect(pages[1], '/login?status=session');
      await checkNotifications(pages[0]);
      assert.equal((await post(pages[1], baseURL)).status(), 401);
      console.log('PASS revoked browser redirected, independent browser still active');
      const result = await post(pages[0], baseURL);
      assert.equal(result.status(), 204);
      assert.match(result.headers()['cache-control'], /no-store/);
      await checkRedirect(pages[0], '/login');
      assert.equal((await post(pages[0], baseURL)).status(), 401);
      await afterSignOut();
      console.log('PASS same-origin global sign-out and session invalidation on another client');
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await exited;
  }
}
