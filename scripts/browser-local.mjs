import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

// Run against the local production build without Supabase configuration.
const gated = new Set(['/community', '/account', '/notifications', '/notifications/settings']);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium' });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const route of ['/', '/login', '/games', '/map', '/store', ...gated]) {
      const response = await page.goto('http://localhost:3124' + route, { waitUntil: 'networkidle' });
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
      if (route === '/') {
        await page.screenshot({ path: '/tmp/dx-home' + width + '.png' });
        await page.getByRole('button', { name: 'Diện mạo' }).click();
        await page.getByRole('group', { name: 'Bảng màu' }).getByRole('button', { name: 'Thanh Mặc' }).click();
        await page.reload({ waitUntil: 'networkidle' });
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
