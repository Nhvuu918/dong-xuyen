import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Run against the local production build without Supabase configuration.
const port = Number(process.env.DX_BROWSER_PORT ?? 3124);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const gated = new Set(['/community', '/account', '/notifications', '/notifications/settings']);
async function checkGames(page) {
  const board = page.locator('#gomoku-board');
  const pieces = board.locator('.gomoku-cell');
  const byName = (section, name) => section.getByRole('button', { name, exact: true });
  assert.equal(await pieces.count(), 225);
  await byName(board, 'Hai người').click();
  await page.waitForSelector('#gomoku-board button[aria-pressed=true]:disabled');
  for (const i of [78, 95, 79, 96, 80, 97, 81, 98, 82]) await pieces.nth(i).click();
  await board.getByText(/X thắng/).waitFor();
  assert.equal(await board.locator('.is-winning-cell').count(), 5);
  assert.equal(await board.locator('[aria-disabled=true].gomoku-cell').count(), 225);
  assert.ok(await board.locator('.gomoku-board').evaluate(el =>
    el.lastElementChild.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1));
  await byName(board, 'Chơi lại').click();
  await byName(board, 'Đấu với máy').click();
  await pieces.nth(112).click();
  await board.locator('.gomoku-o').waitFor();
  assert.equal(await board.locator('.is-last-move.gomoku-o').count(), 1);
  const sudoku = page.locator('#sudoku-board');
  await byName(sudoku, 'Bắt đầu').click();
  const editable = sudoku.locator('[role=gridcell][aria-readonly=false]');
  assert.equal(await editable.count(), 37);
  await editable.first().click();
  await byName(sudoku, 'Ghi chú').click();
  await byName(sudoku, '3').click();
  await byName(sudoku, '5').click();
  await byName(sudoku, 'Hoàn tác').click();
  assert.equal(await sudoku.locator('.pencil').textContent(), '3');
  await byName(sudoku, 'Ghi chú').click();
  await editable.nth(1).press('4');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('dx.sudoku.v1'))?.values.filter(Boolean).length === 45);
  await page.reload({ waitUntil: 'load' });
  await byName(sudoku, 'Tiếp tục').click();
  assert.equal(await editable.nth(1).textContent(), '4');
  assert.equal(await sudoku.locator('.pencil').textContent(), '3');
  const box = await editable.first().boundingBox();
  assert.ok(Math.abs(box.height - box.width) < 1);
  console.log('PASS Caro win, restart, AI, Sudoku keyboard, notes, undo, restore');
}

// Exercise the actual projection and popup path using the Hanoi coordinates
// from map-platform.test.mjs, entirely in memory. No extra app route or DB row.
async function checkMapPin(page) {
  const source = await readFile(new URL('../lib/map-layers.ts', import.meta.url), 'utf8');
  const script = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await page.addScriptTag({ path: 'node_modules/leaflet/dist/leaflet.js' });
  await page.addScriptTag({ content: '(function(exports){' + script + '})(window.layers = {});' });
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.id = 'pin-test';
    host.style.cssText = 'position:fixed;inset:0;z-index:9999';
    document.body.append(host);
    const land = await fetch('/geography/world-50m.json').then(r => r.json());
    const map = window.L.map(host);
    window.layers.installLayers(window.L, map, land, [{
      place_id: 'hanoi', title: 'Hà Nội', location_label: 'Việt Nam', slug: 'ha-noi',
      latitude: 21.0285, longitude: 105.8542,
    }], id => { host.dataset.selected = id; });
    window.removeTestMap = () => { map.remove(); host.remove(); };
  });
  const host = page.locator('#pin-test');
  await host.locator('.atlas-pin').click();
  assert.equal(await host.getAttribute('data-selected'), 'hanoi');
  assert.equal(await host.locator('.leaflet-popup-content a').getAttribute('href'), '/map/ha-noi');
  assert.equal(await host.locator('.leaflet-popup-content strong').textContent(), 'Hà Nội');
  await page.evaluate(() => window.removeTestMap());
  console.log('PASS projected map with pin, popup and details link');
}

async function checkWorld(page) {
  const view = page.locator('.world-view');
  const card = page.locator('#world-info');
  const games = view.locator('[data-place=games]');
  await page.waitForSelector('.world-page[data-paused=false]');
  await page.locator('.world-art img').evaluate(img => img.decode());
  assert.equal(await view.locator('button').count(),8);
  assert.equal(await page.locator('.world-index button').count(),8);
  assert.equal(await page.locator('.atlas').count(),0);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
    .some(e => /world-50m|noto-serif-sc-cjk-/.test(e.name))),false);

  await view.focus();
  await page.keyboard.press('=');
  await page.waitForFunction(() => document.querySelector('.world-tools output').textContent === '140%');
  const x = await games.evaluate(el => el.getBoundingClientRect().x);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(x => document.querySelector('[data-place=games]').getBoundingClientRect().x < x-10,x);
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('.world-tools output').textContent === '100%');
  await games.focus();
  await page.keyboard.press('Enter');
  await card.locator('a[href="/games#sudoku-board"]').waitFor();
  await page.waitForSelector('#world-info:focus');
  await page.keyboard.press('Escape');
  await games.evaluate(el => { if (document.activeElement !== el) throw Error('Lost focus on close'); });

  await page.locator('[data-place=tea]').click();
  await card.locator('a[href="/login"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.world-index button').filter({hasText:'Vân Ngoại'}).click();
  await card.getByText('Chưa mở',{exact:true}).waitFor();
  assert.equal(await card.locator('a').count(),0);
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForSelector('.world-page[data-paused=true] .world-motion input:disabled');
  assert.equal(await page.locator('.world-mist').first().evaluate(el => getComputedStyle(el).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.world-heading a[href="/map?view=places"]').click();
  await page.waitForURL('**/map?view=places');
  assert.equal(await view.count(),0);
  console.log('PASS Sơn Hà Đồ, keyboard, guest access, reduced motion and geographic entry');
}

async function checkWorldFallback(page) {
  // An error boundary arriving after the layout used to rehydrate the workspace twice.
  const boundary = '**/_next/static/chunks/app/error-*.js*';
  let delayed = 0;
  const lateBoundary = async route => {
    delayed++;
    await new Promise(resolve => setTimeout(resolve,120));
    await route.continue();
  };
  if (page.viewportSize().width === 390) await page.route(boundary,lateBoundary);
  const abort = route => route.abort();
  await page.route('**/world/*.avif',abort);
  try {
    await page.goto('http://127.0.0.1:' + port + '/map');
    await page.waitForFunction(() => {
      const img = document.querySelector('.world-art img');
      return img?.currentSrc.endsWith('.webp') && img.naturalWidth > 0;
    });
    await page.route('**/world/*.webp',abort);
    await page.reload();
    await page.locator('.art-failure').waitFor();
    await page.locator('.world-index button').filter({hasText:'Kỳ Viện'}).click();
    await page.locator('#world-info a[href="/games"]').waitFor();
    if (page.viewportSize().width === 390) assert.ok(delayed > 0, 'expected delayed app error boundary');
    console.log('PASS WebP fallback and navigation without artwork');
  } finally {
    await page.unroute(boundary,lateBoundary);
    await page.unroute('**/world/*.avif',abort);
    await page.unroute('**/world/*.webp',abort);
  }
}

async function checkMap(page) {
  const atlas = page.locator('.atlas');
  await atlas.locator('.atlas-land').first().waitFor({ state: 'attached' });
  const visible = await atlas.locator('.atlas-land').evaluateAll(paths =>
    paths.filter(path => path.getBoundingClientRect().width > 30).length);
  assert.ok(visible > 1, 'real projected polygons must render even without published places');
  assert.equal(await atlas.locator('.atlas-pin').count(), 0);
  const label = atlas.locator('.atlas-label').nth(1);
  const before = await label.evaluate(el => el.getBoundingClientRect().x);
  await atlas.locator('.leaflet-control-zoom-in').click();
  await page.waitForFunction(x => Math.abs(document.querySelectorAll('.atlas-label')[1].getBoundingClientRect().x - x) > 5, before);
  console.log('PASS local basemap geometry and zoom without Auth');
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium' });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    const errors = [];
    page.on('pageerror', error => errors.push(new URL(page.url()).pathname + ' ' + error.message));
    for (const route of ['/', '/login', '/games', '/map', '/store', ...gated]) {
      const response = await page.goto('http://127.0.0.1:' + port + route, { waitUntil: 'load', timeout: 60000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log(width, route, response.status(), new URL(page.url()).pathname, overflow, await page.title());
      assert.equal(new URL(page.url()).pathname, route);
      assert.equal(response.status(), gated.has(route) ? 503 : 200, route);
      assert.ok(overflow <= 1);
      if (gated.has(route)) {
        assert.match(response.headers()['cache-control'], /private/);
        assert.match(response.headers()['cache-control'], /no-store/);
        assert.match(response.headers()['content-type'], /^text\/plain/);
        assert.match(await response.text(), /^Dịch vụ tài khoản tạm thời chưa sẵn sàng\. Vui lòng thử lại sau\.$/);
      }
      if (route === '/login') {
        const brand = await page.evaluate(async () => {
          await document.fonts.ready;
          const entries = performance.getEntriesByType('resource');
          return {
            subset: entries.filter(r => r.name.endsWith('/dx-han.woff2')).length,
            fullSlices: entries.filter(r => r.name.includes('/noto-serif-sc-cjk-')).length,
          };
        });
        assert.deepEqual(brand, { subset: 1, fullSlices: 0 }, 'login should only load the small local brand subset for Han text');
      }
      if (route === '/store') {
        await page.locator('.shop-market [role=alert]').waitFor();
        assert.equal(await page.locator('.shop-card').count(),0);
        await page.getByLabel('Chọn bộ sưu tập').selectOption('moon');
        const open=page.getByRole('button',{name:'Xem thử Trăng non',exact:true});
        await open.click();
        const dialog=page.locator('.shop-dialog[open]');
        await dialog.waitFor();
        await dialog.locator('img[src="/shop/frame-moon.svg"]').evaluate(img=>img.decode());
        assert.equal(await dialog.locator('form').count(),0);
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'detached'});
        assert.ok(await open.evaluate(button=>document.activeElement===button));
        assert.ok(await page.locator('.dx-subnav').evaluate(nav=>nav.scrollWidth<=nav.clientWidth+1));
        console.log('PASS catalogue failure, local try-on, keyboard and store navigation');
      }
      if (route === '/games') await checkGames(page);
      if (route === '/map') {
        await checkWorld(page);
        await checkMap(page);
        if (width === 390) await checkMapPin(page);
        await checkWorldFallback(page);
      }
      if (route === '/') {
        assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
          .some(e => e.name.includes('/world/song-nui-'))),false);
        await page.screenshot({ path: '/tmp/dx-home' + width + '.png' });
        await page.getByRole('button', { name: 'Diện mạo' }).click();
        await page.getByRole('combobox', { name: 'Tông màu' }).selectOption({ label: 'Thanh Mặc' });
        await page.waitForFunction(() => document.documentElement.dataset.palette === 'ink');
        await page.reload({ waitUntil: 'load', timeout: 60000 });
        assert.equal(await page.locator('html').getAttribute('data-palette'), 'ink');
        console.log('Palette persisted');
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
