import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('Iteration 56 migration adds owned wall media attachments and single-post deep-link RPC', async () => {
  const migration = await read('../supabase/migrations/202612170042_wall_media_and_deep_links.sql');
  for (const marker of [
    'add column media_path text', 'wall_posts_media_path_check', 'wall_posts_content_check',
    'public.dx_wall_post', 'invalid media', 'wall_media_and_deep_links',
    "'3.0.0-alpha.55'::text", 'pg_catalog.to_jsonb(42)',
  ]) {
    assert.ok(migration.includes(marker), `missing marker ${marker}`);
  }
  const writeBody = migration.slice(
    migration.indexOf('create function public.dx_wall_write'),
    migration.indexOf('$$;', migration.indexOf('create function public.dx_wall_write')) + 3,
  );
  assert.match(writeBody, /actor_id::text/);
  assert.match(writeBody, /dx:block:/);
  assert.match(writeBody, /dx_notification_enqueue/);
});

test('Iteration 56 rollback refuses data loss and restores Iteration 55 signatures', async () => {
  const rollback = await read('../supabase/rollback/202612170042_wall_media_and_deep_links.rollback.sql');
  assert.match(rollback, /Wall media posts present\. Use a forward fix\./);
  assert.match(rollback, /dx_platform_release_status_v55/);
  assert.match(rollback, /drop function if exists public\.dx_wall_post\(bigint\)/);
});

test('wall actions verify owned media path before calling dx_wall_write', async () => {
  const actions = await read('../app/members/actions.ts');
  assert.match(actions, /isOwnedMemberMediaPath\(mediaPath,user\.id\)/);
  assert.ok(actions.indexOf('isOwnedMemberMediaPath') < actions.indexOf("client.rpc('dx_wall_write'"));
  assert.match(actions, /p_media:mediaPath\|\|null/);
});

test('ProfileWall supports media attachments and deep-linked posts past page 1', async () => {
  const wall = await read('../components/profile-wall.tsx');
  const picker = await read('../components/wall-media-input.tsx');
  assert.match(wall, /dx_wall_post/);
  assert.match(wall, /WallMediaInput/);
  assert.match(wall, /dx-member-media/);
  assert.match(picker, /\/api\/profile\/media/);
  assert.match(picker, /name="media_path"/);
});

test('account and studio actions revalidate member wall and verify active sessions', async () => {
  const accountActions = await read('../app/account/actions.ts');
  const studioMembersActions = await read('../app/studio/members/actions.ts');
  const studioCommunityActions = await read('../app/studio/community/actions.ts');
  assert.match(accountActions, /revalidatePath\('\/members\/' \+ user\.id\)/);
  assert.match(studioMembersActions, /dx_session_active/);
  assert.match(studioCommunityActions, /dx_session_active/);
});
