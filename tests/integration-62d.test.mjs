import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('map page populates country filter dynamically from dx_map_countries_list with empty and error states', async () => {
  const page = await read('../app/map/page.tsx');
  assert.match(page, /client\.rpc\('dx_map_countries_list'\)/);
  assert.match(page, /<select name="country" defaultValue=\{countryCode \?\? ''\} aria-label="Lọc theo quốc gia">/);
  assert.match(page, /<option value="">Tất cả quốc gia<\/option>/);
  assert.match(page, /Chưa tải được danh sách quốc gia/);
  assert.match(page, /Chưa có quốc gia nào có địa điểm đã xuất bản/);
  assert.match(page, /Không thể tải danh sách địa điểm lúc này/);
  assert.doesNotMatch(page, /datalist id="dx-map-countries"/);
  assert.doesNotMatch(page, /['"]VN['"]|['"]JP['"]/);
  assert.match(page, /countryCode && !hasSelectedCountry/);
});

test('map filter bar styles select inputs responsively on desktop and mobile', async () => {
  const css = await read('../app/globals.css');
  assert.match(css, /\.map-search input,\.map-search select/);
  assert.match(css, /@media\(max-width:620px\)\{\.map-search\{flex-direction:column\}\.map-search input,\.map-search select,\.map-search button\{width:100%\}/);
});

test('release policy separates engineering_iteration (62) from runtime_version (3.0.0-alpha.63)', async () => {
  const pkg = JSON.parse(await read('../package.json'));
  const manifest = JSON.parse(await read('../RELEASE_MANIFEST.json'));
  const release = await read('../lib/release.ts');
  assert.equal(pkg.version, manifest.runtime_version);
  assert.match(release, new RegExp(`RELEASE_VERSION = '${pkg.version.replaceAll('.', '\\.')}'`));
  assert.match(release, /RELEASE_ITERATION = 62 as const/);
  assert.match(release, /RELEASE_MIGRATION_LEVEL = 50 as const/);
  assert.equal(manifest.engineering_iteration, 62);
  assert.equal(manifest.migration_level, 50);
});
