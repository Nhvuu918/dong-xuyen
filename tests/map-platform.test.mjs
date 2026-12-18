import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isMapSlug, isValidMapCoordinates, normalizeMapQuery, osmEmbedUrl, osmExternalUrl } from '../lib/map-security.ts';

const migration = readFileSync(new URL('../supabase/migrations/202612170012_map_places_events.sql', import.meta.url), 'utf8');
const actions = readFileSync(new URL('../app/map/actions.ts', import.meta.url), 'utf8');
const mapPage = readFileSync(new URL('../app/map/page.tsx', import.meta.url), 'utf8');
const placePage = readFileSync(new URL('../app/map/[slug]/page.tsx', import.meta.url), 'utf8');
const studioPage = readFileSync(new URL('../app/studio/map/page.tsx', import.meta.url), 'utf8');

test('map slugs and coordinates are strictly validated', () => {
  assert.equal(isMapSlug('ho-guom-ha-noi'), true);
  assert.equal(isMapSlug('XSS<script>'), false);
  assert.equal(isMapSlug('ab'), false);
  assert.equal(isValidMapCoordinates(21.0285, 105.8542), true);
  assert.equal(isValidMapCoordinates(91, 105.8), false);
  assert.equal(isValidMapCoordinates(21, Number.NaN), false);
});

test('map search normalizes bounded user input', () => {
  assert.equal(normalizeMapQuery('  Hồ   Gươm  '), 'Hồ Gươm');
  assert.equal(normalizeMapQuery(''), null);
  assert.equal(normalizeMapQuery('x'.repeat(81)), null);
  assert.equal(normalizeMapQuery(null), null);
});

test('OpenStreetMap URLs use validated coordinates and bounded zoom', () => {
  const embed = osmEmbedUrl(21.0285, 105.8542, 15);
  assert.match(embed, /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?/);
  assert.match(embed, /marker=/);
  assert.match(osmExternalUrl(21.0285, 105.8542, 30), /#map=19\//);
  assert.throws(() => osmEmbedUrl(100, 0), TypeError);
});

test('map and event data are RLS protected and public access is mediated by read-only RPCs', () => {
  for (const table of ['dx_map_places','dx_map_events','dx_map_event_rsvps','dx_map_checkins','dx_map_checkin_rate_limits','dx_map_reward_daily']) {
    assert.match(migration, new RegExp(`'${table}'`));
  }
  assert.match(migration, /enable row level security/);
  assert.match(migration, /force row level security/);
  assert.match(migration, /revoke all on public\.%I from public,anon,authenticated/);
  assert.match(migration, /dx_map_places_list/);
  assert.match(migration, /dx_map_place_get/);
});

test('check-in verifies distance, stores no GPS coordinates and caps daily rewards', () => {
  assert.match(migration, /Haversine distance/);
  assert.match(migration, /outside_radius/);
  assert.match(migration, /dx_map_checkin_rate_limits/);
  assert.match(migration, /interval '15 minutes'/);
  assert.match(migration, /window_started_at<=now\(\)-interval '15 minutes'/);
  assert.match(migration, /v_rate\.attempts>=12/);
  assert.match(migration, /unique\(user_id,place_id,checkin_day\)/);
  assert.match(migration, /unique\(user_id,idempotency_key\)/);
  assert.match(migration, /checkin_count>=3/);
  assert.match(migration, /xp_awarded between 0 and 15/);
  assert.match(migration, /coins_awarded between 0 and 5/);
  assert.match(migration, /daily_limit_reached/);
  assert.match(migration, /app\.dx_wallet_entry_type/);
  assert.doesNotMatch(migration, /insert into public\.dx_map_checkins[^;]*latitude|insert into public\.dx_map_checkins[^;]*longitude/is);
});

test('event RSVP is capacity-checked under an event row lock', () => {
  assert.match(migration, /from public\.dx_map_events where id=p_event_id and status='published' and ends_at>=now\(\) for update/);
  assert.match(migration, /ends_at>=now\(\)/);
  assert.match(migration, /event full/);
  assert.match(migration, /on conflict\(event_id,user_id\) do update set status='going'/);
});

test('admin place and event mutations verify the two-admin authorization table', () => {
  assert.match(migration, /dx_map_admin_events_list/);
  assert.match(migration, /dx_map_admin_place_save/);
  assert.match(migration, /dx_map_admin_event_save/);
  assert.match(migration, /exists\(select 1 from dx_private\.admin_slots a where a\.user_id=v_actor\)/);
  assert.match(actions, /dx_is_admin/);
  assert.match(studioPage, /dx_is_admin/);
});

test('place sharing uses existing conversation membership and messaging authorization', () => {
  assert.match(migration, /public\.dx_send_message\(p_conversation_id/);
  assert.match(actions, /dx_map_share_place/);
  assert.match(placePage, /shareMapPlace/);
});

test('public map, event participation and admin Studio are connected', () => {
  assert.match(mapPage, /dx_map_places_list/);
  assert.match(mapPage, /dx_map_events_list/);
  assert.match(placePage, /dx_map_place_get/);
  assert.match(studioPage, /dx_map_admin_places_list/);
  assert.match(studioPage, /dx_map_admin_event_save|saveMapEvent/);
});

test('map rollback removes the new RPC surface and map-owned tables', () => {
  const rollback = readFileSync(new URL('../supabase/rollback/202612170012_map_places_events.rollback.sql', import.meta.url), 'utf8');
  for (const fn of ['dx_map_share_place','dx_map_my_checkins','dx_map_checkin','dx_map_event_rsvp','dx_map_admin_event_save','dx_map_admin_place_save','dx_map_admin_events_list','dx_map_admin_places_list','dx_map_events_list','dx_map_place_get','dx_map_places_list']) {
    assert.match(rollback, new RegExp(`drop function if exists public\\.${fn}`));
  }
  for (const table of ['dx_map_reward_daily','dx_map_checkin_rate_limits','dx_map_checkins','dx_map_event_rsvps','dx_map_events','dx_map_places']) {
    assert.match(rollback, new RegExp(`drop table if exists public\\.${table}`));
  }
});
