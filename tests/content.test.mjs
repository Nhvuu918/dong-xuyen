import test from 'node:test';
import assert from 'node:assert/strict';
import { fallback, parseContent, resolveContentMedia, isMediaPath } from '../lib/content-schema.ts';
const origin = 'https://example.supabase.co';
const actor = '11111111-1111-4111-8111-111111111111';
const asset = '22222222-2222-4222-8222-222222222222';
const path = `${actor}/${asset}.webp`;
test('valid fallback includes default appearance and image slots', () => assert.deepEqual(parseContent(fallback, origin), fallback));
test('invalid payload rejected', () => assert.equal(parseContent({ name: 'x' }, origin), null));
test('media object path must be a UUID-owned path', () => assert.equal(isMediaPath(path), true));
test('reject external and script URLs as logo assets', () => {
  assert.equal(parseContent({ ...fallback, logo: 'https://evil.example/a' }, origin), null);
  assert.equal(parseContent({ ...fallback, logo: 'javascript:alert(1)' }, origin), null);
});
test('accept valid media path for brand logo and image slots', () => {
  const parsed = parseContent({ ...fallback, logo: path, heroImage: path, backgroundImage: '', brandAvatar: path }, origin);
  assert.ok(parsed);
  assert.equal(parsed.logo, path);
});
test('resolve media paths only against the configured Supabase origin', () => {
  const parsed = parseContent({ ...fallback, logo: path, heroImage: path }, origin);
  assert.ok(parsed);
  const resolved = resolveContentMedia(parsed, origin);
  assert.equal(resolved.logo, `${origin}/storage/v1/object/public/dx-site-media/${path}`);
  assert.equal(resolved.heroImage, `${origin}/storage/v1/object/public/dx-site-media/${path}`);
});
test('reject malformed media paths', () => {
  assert.equal(parseContent({ ...fallback, logo: 'user/image.svg' }, origin), null);
  assert.equal(parseContent({ ...fallback, heroImage: 'https://evil.example/a.png' }, origin), null);
});
test('reject oversized quote and malformed sections', () => {
  assert.equal(parseContent({ ...fallback, quote: 'x'.repeat(1001) }, origin), null);
  assert.equal(parseContent({ ...fallback, sections: [null] }, origin), null);
});
test('reject unsupported site appearance values', () => {
  assert.equal(parseContent({ ...fallback, appearance: { ...fallback.appearance, defaultPalette: 'neon' } }, origin), null);
});
test('strip unknown fields', () => assert.equal('secret' in parseContent({ ...fallback, secret: 'x' }, origin), false));
test('unicode length matches PostgreSQL character length', () => assert.ok(parseContent({ ...fallback, name: '🌸'.repeat(200) }, origin)));
test('unicode limit enforced', () => assert.equal(parseContent({ ...fallback, name: '🌸'.repeat(201) }, origin), null));
