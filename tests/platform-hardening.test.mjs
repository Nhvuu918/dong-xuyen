import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseSupabaseOrigin,
  readSupabasePublicConfig,
  readStorageServerConfig,
  isOwnedMemberMediaPath,
} from '../lib/runtime-config.ts';

const userId = '7bd08206-870f-58e0-870f-c58e06886665';

test('Supabase endpoint accepts HTTPS origins and normalizes trailing slash', () => {
  assert.equal(parseSupabaseOrigin('https://project.supabase.co/'), 'https://project.supabase.co');
});

test('Supabase endpoint allows localhost only outside production', () => {
  assert.equal(parseSupabaseOrigin('http://localhost:54321', false), 'http://localhost:54321');
  assert.equal(parseSupabaseOrigin('http://localhost:54321', true), null);
});

test('Supabase endpoint rejects credentials, paths, queries and insecure public hosts', () => {
  assert.equal(parseSupabaseOrigin('https://user:pass@project.supabase.co'), null);
  assert.equal(parseSupabaseOrigin('https://project.supabase.co/rest/v1'), null);
  assert.equal(parseSupabaseOrigin('https://project.supabase.co?x=1'), null);
  assert.equal(parseSupabaseOrigin('http://project.supabase.co'), null);
});

test('public Supabase configuration requires a bounded anon key', () => {
  assert.deepEqual(readSupabasePublicConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'a'.repeat(24) }, true), {
    url: 'https://project.supabase.co', anonKey: 'a'.repeat(24),
  });
  assert.equal(readSupabasePublicConfig({ SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'short' }, true), null);
});

test('storage configuration requires server-only service role key', () => {
  const env = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'a'.repeat(24), SUPABASE_SERVICE_ROLE_KEY: 's'.repeat(32) };
  assert.equal(readStorageServerConfig(env, true).serviceRoleKey, 's'.repeat(32));
  assert.equal(readStorageServerConfig({ ...env, NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: 'leaked' }, true), null);
  assert.equal(readStorageServerConfig({ ...env, SUPABASE_SERVICE_ROLE_KEY: '' }, true), null);
  assert.equal(readStorageServerConfig({ ...env, SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_ANON_KEY }, true), null);
});

test('member media path is bound to the authenticated account and exact object shape', () => {
  const path = `${userId}/c2b9d1c1-12ab-4cde-8f10-123456789abc.webp`;
  assert.equal(isOwnedMemberMediaPath(path, userId), true);
  assert.equal(isOwnedMemberMediaPath(path, '8bd08206-870f-58e0-870f-c58e06886665'), false);
  assert.equal(isOwnedMemberMediaPath(`${userId}/../avatar.png`, userId), false);
  assert.equal(isOwnedMemberMediaPath(`${userId}/avatar.svg`, userId), false);
});

test('global security headers are configured without weakening framing and referrer policy', async () => {
  const source = await readFile(new URL('../next.config.ts', import.meta.url), 'utf8');
  for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security']) {
    assert.ok(source.includes(header), `missing ${header}`);
  }
  assert.match(source, /X-Frame-Options', value: 'DENY'/);
  assert.match(source, /geolocation=\(self\)/);
});

test('middleware refreshes sessions for all authenticated product modules and disables caching', async () => {
  const source = await readFile(new URL('../middleware.ts', import.meta.url), 'utf8');
  for (const route of ['/account/:path*', '/studio/:path*', '/community/:path*', '/members/:path*', '/notifications/:path*', '/games/:path*', '/store/:path*', '/map/:path*', '/api/profile/:path*', '/api/studio/:path*']) {
    assert.ok(source.includes(route), `middleware missing ${route}`);
  }
  assert.match(source, /private, no-store/);
  assert.match(source, /client\.auth\.getUser\(\)/);
});

test('both upload endpoints reject missing or malformed Content-Length before parsing multipart bodies', async () => {
  for (const path of ['../app/api/profile/media/route.ts', '../app/api/studio/media/route.ts']) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /content_length_required/);
    assert.ok(source.indexOf('content_length_required') < source.indexOf('request.formData()'));
    assert.match(source, /Number\.isSafeInteger\(declaredLength\)/);
  }
});

test('profile action validates media ownership before calling the profile RPC', async () => {
  const source = await readFile(new URL('../app/account/actions.ts', import.meta.url), 'utf8');
  assert.match(source, /isOwnedMemberMediaPath\(avatarPath, user\.id\)/);
  assert.match(source, /isOwnedMemberMediaPath\(coverPath, user\.id\)/);
  assert.ok(source.indexOf('isOwnedMemberMediaPath') < source.indexOf("client.rpc('dx_update_profile'"));
});

test('release readiness RPC exposes aggregate checks and verifies forced RLS', async () => {
  const source = await readFile(new URL('../supabase/migrations/202612170013_platform_release_gate.sql', import.meta.url), 'utf8');
  assert.match(source, /relrowsecurity is not true or c\.relforcerowsecurity is not true/);
  assert.match(source, /dx_platform_release_status\(\)/);
  assert.match(source, /'ready'/);
  assert.match(source, /dx-site-media/);
  assert.match(source, /dx-member-media/);
  assert.match(source, /admin_slots/);
  assert.match(source, /dx_private\.dx_user_is_active/);
  assert.match(source, /dx_verified_member_after_confirm/);
  assert.match(source, /grant execute on function public\.dx_platform_release_status\(\) to anon, authenticated/i);
  assert.doesNotMatch(source, /service_role|SUPABASE_SERVICE_ROLE_KEY/i);
});

test('readiness endpoint does not expose secrets or raw database errors', async () => {
  const source = await readFile(new URL('../app/api/ready/route.ts', import.meta.url), 'utf8');
  assert.match(source, /dx_platform_release_status/);
  assert.match(source, /database_schema/);
  assert.doesNotMatch(source, /error\.message|serviceRoleKey\s*[,}]/);
});


test('Supabase local config enables ordered migrations and email confirmation for development', async () => {
  const source = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.match(source, /project_id = "dong-xuyen-v3"/);
  assert.match(source, /\[db\.migrations\]/);
  assert.match(source, /\[local_smtp\]/);
  assert.doesNotMatch(source, /\[inbucket\]/);
  assert.match(source, /enable_confirmations = true/);
  assert.match(source, /otp_length = 6/);
});

test('release verifier checks migration sequence, transaction boundaries and SECURITY DEFINER search_path', async () => {
  const source = await readFile(new URL('../scripts/verify-release.mjs', import.meta.url), 'utf8');
  assert.match(source, /Migration sequence gap/);
  assert.match(source, /SECURITY DEFINER without an empty search_path/);
  assert.match(source, /Missing rollback/);
  assert.match(source, /package-lock\.json is missing/);
});


test('database release contract test checks grants, response shape and secret-field exclusion', async () => {
  const source = await readFile(new URL('../supabase/tests/platform_release_gate.sql', import.meta.url), 'utf8');
  assert.match(source, /has_function_privilege\('anon'/i);
  assert.match(source, /member_provisioning_triggers/);
  assert.match(source, /service_role_key/);
  assert.match(source, /rollback;/i);
});


test('CSP starts in report-only mode with restrictive baseline directives and OSM map support', async () => {
  const source = await readFile(new URL('../next.config.ts', import.meta.url), 'utf8');
  assert.match(source, /Content-Security-Policy-Report-Only/);
  for (const directive of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'", "frame-src https:\/\/www\.openstreetmap\.org"]) {
    assert.ok(source.includes(directive), `missing CSP directive ${directive}`);
  }
  assert.doesNotMatch(source, /Content-Security-Policy',/);
});

test('Iteration 21 release gate covers commerce, map, game and private schema isolation', async () => {
  const migration = await readFile(new URL('../supabase/migrations/202612170014_full_platform_release_gate.sql', import.meta.url), 'utf8');
  for (const table of ['dx_store_cart_items','dx_store_coin_transfers','dx_game_user_quests','dx_map_event_rsvps','dx_map_checkin_rate_limits','dx_community_reports']) {
    assert.ok(migration.includes(`'public.${table}'`), `release gate missing ${table}`);
  }
  for (const check of ['private_schema_isolated','economy_ledger_triggers','member_provisioning_triggers']) assert.ok(migration.includes(check));
  assert.match(migration, /'version','3\.0\.0-alpha\.23'/);
  assert.match(migration, /'migration_level',14/);
  assert.match(migration, /grant execute on function public\.dx_platform_release_status\(\) to anon,authenticated/i);
  assert.doesNotMatch(migration, /SUPABASE_SERVICE_ROLE_KEY|service_role_key/i);
});

test('Iteration 21 release gate has a transactional rollback restoring the prior readiness contract', async () => {
  const rollback = await readFile(new URL('../supabase/rollback/202612170014_full_platform_release_gate.rollback.sql', import.meta.url), 'utf8');
  assert.match(rollback, /^--[\s\S]*?begin;/i);
  assert.match(rollback, /'version','3\.0\.0-alpha\.22'/);
  assert.match(rollback, /'migration_level',13/);
  assert.match(rollback, /commit;\s*$/i);
});

test('release gate inventory covers every application table created by migrations 001-012', async () => {
  const { readdir } = await import('node:fs/promises');
  const migrationDir = new URL('../supabase/migrations/', import.meta.url);
  const names = (await readdir(migrationDir)).filter((name) => /^20261217(000[1-9]|001[0-2])_.*\.sql$/.test(name));
  const createdPublicTables = new Set();
  for (const name of names) {
    const source = await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
    for (const match of source.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/ig)) createdPublicTables.add(match[1]);
  }
  const gate = await readFile(new URL('../supabase/migrations/202612170014_full_platform_release_gate.sql', import.meta.url), 'utf8');
  for (const table of createdPublicTables) assert.ok(gate.includes(`'public.${table}'`), `release gate inventory omits public.${table}`);
  assert.ok(createdPublicTables.size >= 40, `unexpectedly small application table inventory: ${createdPublicTables.size}`);
});

test('release gate checks every private operational table and keeps the schema isolated', async () => {
  const gate = await readFile(new URL('../supabase/migrations/202612170014_full_platform_release_gate.sql', import.meta.url), 'utf8');
  for (const table of ['admin_slots','cms_revisions','cms_drafts','media_assets','member_media_upload_events','user_blocks']) {
    assert.ok(gate.includes(`'dx_private.${table}'`), `private inventory omits ${table}`);
  }
  assert.match(gate, /has_schema_privilege\('anon','dx_private','USAGE'\)/);
  assert.match(gate, /has_table_privilege\('authenticated'/);
});

test('Iteration 23 release readiness RLS inventory matches the private CMS table schemas', async () => {
  const gate = await readFile(new URL('../supabase/migrations/202612170016_release_contract_v3.sql', import.meta.url), 'utf8');
  const sqlTest = await readFile(new URL('../supabase/tests/release_candidate.sql', import.meta.url), 'utf8');
  assert.match(gate, /'dx_private\.cms_drafts'/);
  assert.match(gate, /'dx_private\.media_assets'/);
  assert.doesNotMatch(gate, /'public\.cms_drafts'|'public\.media_assets'/);
  assert.match(sqlTest, /v_checks->'forced_rls' is distinct from 'true'::jsonb/);
});
