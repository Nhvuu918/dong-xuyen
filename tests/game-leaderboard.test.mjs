import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Iteration 47 leaderboard RPC validates filters, ranks deterministically and hides blocked members', async () => {
  const migration = await read('../supabase/migrations/202612170033_game_leaderboard_v2.sql');
  const start = migration.indexOf('create or replace function public.dx_game_leaderboard_v2');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end + 3).toLowerCase();
  assert.ok(start >= 0 && end > start);
  assert.match(body, /dx:game-leaderboard-v2/);
  assert.match(body, /dx_private\.dx_actor_active\(\)/);
  assert.match(body, /dx_private\.dx_actor_active\(\)/);
  assert.match(body, /dx_private\.dx_are_blocked/);
  assert.match(body, /row_number\(\) over/);
  assert.match(body, /p_metric not in \('xp','coins','wins','games'\)/);
  assert.match(body, /greatest\(1,least\(coalesce\(p_limit,20\),50\)\)/);
  assert.match(body, /p_game_key is null or s\.game_key=p_game_key/);
  assert.match(body, /win_rate/);
});

test('Game Center loads overall and per-game rankings and exposes accessible ranking controls', async () => {
  const page = await read('../app/games/page.tsx');
  const component = await read('../components/game-center.tsx');
  assert.equal((page.match(/dx_game_leaderboard_v2/g) ?? []).length, 3);
  assert.match(page, /p_metric: 'xp'/);
  assert.match(page, /p_game_key: 'tic-tac-toe', p_metric: 'wins'/);
  assert.match(page, /p_game_key: 'gomoku', p_metric: 'wins'/);
  assert.match(component, /Toàn hệ thống/);
  assert.match(component, /Cờ XO/);
  assert.match(component, /Cờ Caro/);
  assert.match(component, /aria-pressed/);
  assert.match(component, /win_rate/);
});

test('leaderboard migration is reversible, authenticated-only and included in staging acceptance', async () => {
  const migration = await read('../supabase/migrations/202612170033_game_leaderboard_v2.sql');
  const rollback = await read('../supabase/rollback/202612170033_game_leaderboard_v2.rollback.sql');
  const sql = await read('../supabase/tests/game_leaderboard.sql');
  const runner = await read('../scripts/run-sql-acceptance.mjs');
  assert.match(migration, /revoke all on function public\.dx_game_leaderboard_v2\(text,text,integer\) from public,anon,authenticated/i);
  assert.match(migration, /grant execute on function public\.dx_game_leaderboard_v2\(text,text,integer\) to authenticated/i);
  assert.match(migration, /'3\.0\.0-alpha\.46'::text/);
  assert.match(migration, /to_jsonb\(33\)/);
  assert.match(rollback, /drop function if exists public\.dx_game_leaderboard_v2/i);
  assert.match(rollback, /dx_platform_release_status_v46/);
  assert.match(sql, /leaderboard RPC grants are not authenticated-only/);
  assert.match(sql, /game_leaderboard_privacy/);
  assert.match(runner, /'game_leaderboard\.sql'/);
});
