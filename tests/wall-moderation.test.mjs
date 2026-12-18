import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('Iteration 57 migration isolates wall_reports with FORCE RLS and audited Admin moderation', async () => {
  const migration = await read('../supabase/migrations/202612170043_wall_moderation_and_reports.sql');
  for (const marker of [
    'create table dx_private.wall_reports',
    'enable row level security',
    'force row level security',
    'revoke all on table dx_private.wall_reports from public,anon,authenticated',
    'public.dx_wall_report',
    'public.dx_admin_list_wall_reports',
    'public.dx_admin_moderate_wall_report',
    'dx_admin_audit_events',
    'wall_moderation',
    "'3.0.0-alpha.56'::text",
    'pg_catalog.to_jsonb(43)',
  ]) {
    assert.ok(migration.includes(marker), `missing marker ${marker}`);
  }
});

test('Iteration 57 rollback guards existing reports and restores Iteration 56 release contract', async () => {
  const rollback = await read('../supabase/rollback/202612170043_wall_moderation_and_reports.rollback.sql');
  assert.match(rollback, /Wall reports present\. Use a forward fix\./);
  assert.match(rollback, /dx_platform_release_status_v56/);
  assert.match(rollback, /drop table if exists dx_private\.wall_reports/);
});

test('ProfileWall exposes post and comment reporting forms backed by reportWallContent', async () => {
  const wall = await read('../components/profile-wall.tsx');
  const actions = await read('../app/members/actions.ts');
  assert.match(wall, /reportWallContent/);
  assert.match(wall, /Báo cáo bài viết/);
  assert.match(wall, /Báo cáo bình luận/);
  assert.match(actions, /export async function reportWallContent/);
  assert.match(actions, /dx_wall_report/);
  assert.ok(actions.indexOf('dx_session_active', actions.indexOf('reportWallContent')) < actions.indexOf("client.rpc('dx_wall_report'"));
});

test('Studio community moderation renders wall reports and revalidates audit log', async () => {
  const page = await read('../app/studio/community/page.tsx');
  const actions = await read('../app/studio/community/actions.ts');
  assert.match(page, /dx_session_active/);
  assert.match(page, /dx_admin_list_wall_reports/);
  assert.match(page, /Báo cáo Tường nhà/);
  assert.match(page, /moderateWallReport/);
  assert.match(actions, /dx_admin_moderate_wall_report/);
  assert.match(actions, /revalidatePath\('\/studio\/audit'\)/);
});

test('store cosmetic equip/unequip revalidates the member wall route', async () => {
  const storeActions = await read('../app/store/actions.ts');
  assert.match(storeActions, /revalidatePath\('\/members\/' \+ user\.id\)/);
});
