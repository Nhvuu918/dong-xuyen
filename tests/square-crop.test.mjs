import test from 'node:test';
import assert from 'node:assert/strict';
import { centered, cropGeometry } from '../lib/square-crop.ts';

test('square crop clamps offsets without gaps and rotates bounds for EXIF-oriented dimensions', () => {
  const crop = { ...centered, x: 8, y: -2 };
  assert.deepEqual(cropGeometry(1200, 600, crop), { ...centered, x: .5, scale: 1/600 });
  const rotated = cropGeometry(1200, 600, { ...crop, turns: 1 });
  assert.equal(rotated.x, 0);
  assert.equal(rotated.y, -.5);
  const zoom = cropGeometry(900, 900, { ...crop, zoom: 7 });
  assert.equal(zoom.zoom, 4);
  assert.equal(zoom.x, 1.5);
  assert.equal(zoom.y, -1.5);
});
