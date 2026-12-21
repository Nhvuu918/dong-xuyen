import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { camera, decorations, eventUrl, frameLandmark, geographicView, landmarks, legacyAnchor, localLight,
  maxZoom, navigation, overview, placesUrl, regions, world, zoomAround } from '../lib/world.ts';

const root = new URL('../',import.meta.url);
const region = id => regions.find(r => r.id === id);
test('each bilingual region has one distinct hit area on the uncropped illustration', () => {
  assert.deepEqual(regions.map(r => r.id).sort(), ['arts','beyond','city','events','games','garden','market','tea']);
  assert.equal(Object.keys(landmarks).length, regions.length);
  for (const r of regions) {
    assert.ok(r.name && r.description && r.activity);
    assert.match(r.han,/^\p{Script=Han}+$/u);
    const {x,y,w,h,label,icon} = landmarks[r.id];
    assert.ok(x >= w/2 && y >= h/2 && x+w/2 <= world.width && y+h/2 <= world.height);
    assert.ok(icon && label > y && label < world.height);
    for (const other of regions.filter(o => o !== r)) {
      const b = landmarks[other.id];
      assert.ok(Math.abs(b.x-x) >= (w+b.w)/2 || Math.abs(b.y-y) >= (h+b.h)/2);
    }
  }
});

test('gates target implemented internal routes and real section anchors', () => {
  const sections = {
    '/games#gomoku-board':'components/gomoku-center.tsx', '/games#sudoku-board':'components/sudoku-center.tsx',
    '/games#xo-board':'components/game-center.tsx', '/games#thanh-tuu':'components/gomoku-center.tsx',
    '/account#anh-dai-dien':'components/profile-media-picker.tsx', [eventUrl]:'app/map/page.tsx',
  };
  for (const {href} of regions.flatMap(r => r.gates)) {
    const url = new URL(href,'https://dx.invalid');
    assert.equal(url.origin,'https://dx.invalid');
    const path = 'app' + (url.pathname === '/' ? '' : url.pathname) + '/page.tsx';
    assert.ok(statSync(new URL(path,root)).isFile());
    if (url.hash) {
      assert.ok(sections[href],href);
      assert.ok(readFileSync(new URL(sections[href],root),'utf8').includes('id="' + url.hash.slice(1) + '"'));
    }
  }
});

test('only verified roles receive private shortcuts and closed land has no entry', () => {
  for (const audience of ['guest','unknown','member','admin']) {
    assert.deepEqual(navigation(region('beyond'),audience),{state:'closed',links:[]});
    assert.equal(navigation(region('games'),audience).links.length,4);
    assert.equal(navigation(region('market'),audience).links.length, ['member','admin'].includes(audience) ? 3 : 1);
    assert.equal(navigation(region('city'),audience).links.length, ['member','admin'].includes(audience) ? 3 : 1);
  }
  for (const id of ['arts','tea','garden']) {
    assert.deepEqual(navigation(region(id),'guest'),{state:'login',links:[]});
    assert.deepEqual(navigation(region(id),'unknown'),{state:'unknown',links:[]});
  }
  assert.deepEqual(navigation(region('arts'),'member'),{state:'denied',links:[]});
  assert.equal(navigation(region('arts'),'admin').links[0].href,'/studio');
  assert.equal(navigation(region('tea'),'member').links[0].href,'/community');
  assert.equal(navigation(region('garden'),'member').links[0].href,'/account');
});

test('legacy filters, share errors and event and check-in fragments stay geographic', () => {
  assert.equal(geographicView({}),false);
  assert.equal(geographicView({view:'places'}),true);
  for (const k of ['q','category','country','status']) assert.equal(geographicView({[k]:''}),true);
  assert.equal(legacyAnchor('#su-kien'),eventUrl);
  assert.equal(legacyAnchor('#lich-su-checkin'),placesUrl+'#lich-su-checkin');
  assert.equal(legacyAnchor('#vung-dat'),null);
});

test('pan and pinch preserve the focal point inside bounded world coordinates', () => {
  assert.deepEqual(camera(22,-42,0),overview);
  assert.deepEqual(camera(22,-42,100),{x:0,y:1-maxZoom,zoom:maxZoom});
  const from = {x:.5,y:.25}, to = {x:.75,y:.5};
  const zoomed = zoomAround(overview,from,to,3);
  assert.deepEqual(zoomed,{x:-.75,y:-.25,zoom:3});
  assert.deepEqual(zoomAround(zoomed,to,to,1/3),overview);
  for (const {id} of regions) {
    const {x,y,zoom} = frameLandmark(id,2.15);
    const pin = landmarks[id];
    const left = x + pin.x/world.width*zoom, top = y + pin.y/world.height*zoom;
    assert.ok(left > 0 && left < 1 && top > 0 && top < 1);
  }
});

test('four device-time phases and cosmetic presets have no location dependency', () => {
  assert.deepEqual([0,4,5,6,7,16,17,18,19,23].map(localLight),
    ['night','night','dawn','dawn','day','day','dusk','dusk','night','night']);
  for (const key of ['spring','summer','autumn','winter','tet','moon','christmas','festival','none']) {
    assert.ok(decorations[key].shape && decorations[key].title && decorations[key].color);
  }
});

test('responsive art and Han font stay inside measured per-file budgets', () => {
  for (const [path,kib] of Object.entries({
    'world/song-nui-880.avif':180,'world/song-nui-1536.avif':450,
    'world/song-nui-880.webp':230,'world/song-nui-1536.webp':640,'fonts/dx-atlas-han.woff2':10,
  })) {
    const size = statSync(new URL('public/'+path,root)).size;
    assert.ok(size > 0 && size <= kib*1024,path);
  }
});
