import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRasterImage, isMediaKind, MAX_MEDIA_BYTES, sanitizeOriginalName } from '../lib/media-security.ts';

test('detects JPEG from its binary signature', () => assert.equal(detectRasterImage(Uint8Array.from([0xff,0xd8,0xff,0x00])).contentType, 'image/jpeg'));
test('detects PNG from its complete signature', () => assert.equal(detectRasterImage(Uint8Array.from([137,80,78,71,13,10,26,10])).extension, 'png'));
test('detects WebP from RIFF and WEBP markers', () => assert.equal(detectRasterImage(Uint8Array.from([...Buffer.from('RIFF'),0,0,0,0,...Buffer.from('WEBP')])).contentType, 'image/webp'));
test('rejects SVG, HTML and unknown file signatures', () => {
  assert.equal(detectRasterImage(Buffer.from('<svg onload=alert(1)>')), null);
  assert.equal(detectRasterImage(Buffer.from('<html>')), null);
  assert.equal(detectRasterImage(new Uint8Array([0,1,2,3])), null);
});
test('accepts only known media categories', () => {
  assert.equal(isMediaKind('hero'), true);
  assert.equal(isMediaKind('system'), false);
});
test('sanitizes path separators and control characters from file names', () => {
  assert.equal(sanitizeOriginalName('../pear\nblossom.png', 'image.png'), '.._pearblossom.png');
});
test('enforces the 8 MiB media limit', () => assert.equal(MAX_MEDIA_BYTES, 8388608));
