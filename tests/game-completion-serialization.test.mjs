import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('game completion serializes per-user stats, achievements and quests before mutation', async () => {
  const migration = await read('../supabase/migrations/202612170032_game_completion_serialization.sql');
  const start = migration.indexOf('create or replace function dx_private.dx_game_record_completion');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end + 3).toLowerCase();
  assert.ok(body.indexOf("'dx:game-completion:'") >= 0);
  assert.ok(body.indexOf("'dx:game-completion:'") < body.indexOf('insert into public.dx_game_user_stats'));
  assert.match(body, /p_result not in \('win','loss','draw'\)/);
});

test('Tic-Tac-Toe acquires participant locks and writes rewards in stable UUID order', async () => {
  const migration = await read('../supabase/migrations/202612170032_game_completion_serialization.sql');
  const start = migration.indexOf('create or replace function public.dx_game_play_move');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end + 3).toLowerCase();
  assert.match(body, /order by u/);
  assert.ok(body.indexOf("'dx:game-completion:'") < body.indexOf('dx_award_game_reward'));
  assert.ok((body.match(/for v_reward_user in/g) ?? []).length >= 2);
});

test('Gomoku acquires both participant locks before daily rewards and completion updates', async () => {
  const migration = await read('../supabase/migrations/202612170032_game_completion_serialization.sql');
  const start = migration.indexOf('create or replace function public.dx_gomoku_play_move');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end + 3).toLowerCase();
  assert.match(body, /order by u/);
  assert.ok(body.indexOf("'dx:game-completion:'") < body.indexOf('dx_award_gomoku_reward'));
  assert.match(body, /dx_game_record_completion\(v_reward_user/);
});

test('release readiness fails closed unless all game completion locks are present', async () => {
  const migration = await read('../supabase/migrations/202612170032_game_completion_serialization.sql');
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  assert.match(release, /RELEASE_VERSION = '3\.0\.0-alpha\.63'/);
  assert.match(release, /RELEASE_ITERATION = 62/);
  assert.match(release, /RELEASE_MIGRATION_LEVEL = 52/);
  assert.equal(pkg.version, '3.0.0-alpha.63');
  assert.match(migration, /game_completion_serialization/);
  assert.match(migration, /v_ready:=.*v_completion_lock_ok.*v_ttt_order_ok.*v_gomoku_order_ok/s);
});

test('SQL acceptance runner includes game completion concurrency contract', async () => {
  const runner = await read('../scripts/run-sql-acceptance.mjs');
  const sql = await read('../supabase/tests/game_completion_serialization.sql');
  assert.match(runner, /'game_completion_serialization\.sql'/);
  assert.match(sql, /dx_game_record_completion/);
  assert.match(sql, /game_completion_serialization/);
});
