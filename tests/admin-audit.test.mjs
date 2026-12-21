import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Admin audit captures metadata only for the two active Admin seats', async () => {
  const migration = await read('../supabase/migrations/202612170037_admin_audit_and_bootstrap.sql');
  assert.match(migration, /create table dx_private\.dx_admin_audit_events/);
  assert.match(migration, /actor_user_id uuid not null/);
  assert.match(migration, /actor_slot smallint not null check \(actor_slot in \(1,2\)\)/);
  assert.match(migration, /dx_actor_active\(\)/);
  assert.match(migration, /dx_private\.admin_slots/);
  assert.match(migration, /tg_table_schema\|\|'.'\|\|tg_table_name\|\|':'\|\|tg_op/);
  assert.doesNotMatch(migration, /message_body|email_address|coin_amount|report_details/i);
});

test('Admin audit is private, append-only and readable only through the Admin RPC', async () => {
  const migration = await read('../supabase/migrations/202612170037_admin_audit_and_bootstrap.sql');
  assert.match(migration, /enable row level security/);
  assert.match(migration, /force row level security/);
  assert.match(migration, /revoke all on table dx_private\.dx_admin_audit_events from public, anon, authenticated/);
  assert.match(migration, /revoke all on sequence dx_private\.dx_admin_audit_events_id_seq from public, anon, authenticated/);
  assert.match(migration, /before update or delete on dx_private\.dx_admin_audit_events/);
  assert.match(migration, /before truncate on dx_private\.dx_admin_audit_events/);
  assert.match(migration, /public\.dx_admin_audit_list/);
  assert.match(migration, /admin_slots/);
  assert.match(migration, /grant execute on function public\.dx_admin_audit_list\(bigint,integer\) to authenticated/);
});

test('Two-Admin bootstrap requires two distinct confirmed accounts and never overwrites seats', async () => {
  const bootstrap = await read('../supabase/bootstrap/assign_two_admins.sql');
  assert.match(bootstrap, /REPLACE_WITH_FIRST_ADMIN_EMAIL/);
  assert.match(bootstrap, /REPLACE_WITH_SECOND_ADMIN_EMAIL/);
  assert.match(bootstrap, /email_confirmed_at is not null/);
  assert.match(bootstrap, /v_admin_one_email=v_admin_two_email/);
  assert.match(bootstrap, /if v_slots=0 then/);
  assert.match(bootstrap, /elsif v_slots=2/);
  assert.match(bootstrap, /never overwrites existing seats/i);
  assert.doesNotMatch(bootstrap, /password\s*[:=]|service_role_key\s*[:=]/i);
});

test('Admin audit UI uses the protected reader and is linked from Studio', async () => {
  const page = await read('../app/studio/audit/page.tsx');
  const home = await read('../app/studio/page.tsx');
  assert.match(page, /dx_session_active/);
  assert.match(page, /dx_is_admin/);
  assert.match(page, /dx_admin_audit_list/);
  assert.match(page, /p_limit: 51/);
  assert.match(page, /Asia\/Ho_Chi_Minh/);
  assert.match(home, /\/studio\/audit/);
});

test('Iteration 51 release identity and SQL acceptance are synchronized', async () => {
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  const runner = await read('../scripts/run-sql-acceptance.mjs');
  const sql = await read('../supabase/tests/admin_audit_access.sql');
  assert.match(release, /RELEASE_VERSION = '3\.0\.0-alpha\.63'/);
  assert.match(release, /RELEASE_ITERATION = 62/);
  assert.match(release, /RELEASE_MIGRATION_LEVEL = 53/);
  assert.equal(pkg.version, '3.0.0-alpha.63');
  assert.match(runner, /admin_audit_access\.sql/);
  assert.match(sql, /admin_audit_immutable/);
});
