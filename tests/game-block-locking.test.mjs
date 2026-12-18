import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/202612170030_game_join_block_locking.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../supabase/rollback/202612170030_game_join_block_locking.rollback.sql', import.meta.url), 'utf8');
const acceptance = await readFile(new URL('../supabase/tests/game_block_locking.sql', import.meta.url), 'utf8');
const runner = await readFile(new URL('../scripts/run-sql-acceptance.mjs', import.meta.url), 'utf8');

function bodyFor(name) {
  const start = migration.indexOf(`create or replace function public.${name}`);
  const end = migration.indexOf('$$;', start);
  assert.ok(start >= 0 && end > start, `${name} must be defined in migration 030`);
  return migration.slice(start, end + 3).toLowerCase();
}

test('Tic-Tac-Toe join serializes its block check after locking the room and user pair', () => {
  const body = bodyFor('dx_game_join_by_code');
  const roomLock = body.indexOf('for update');
  const pairLock = body.indexOf("'dx:block:'");
  const blockedCheck = body.indexOf('dx_are_blocked');
  assert.ok(roomLock >= 0 && roomLock < pairLock && pairLock < blockedCheck);
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /least\(v_room\.player_x,auth\.uid\(\)\)/);
  assert.match(body, /greatest\(v_room\.player_x,auth\.uid\(\)\)/);
});

test('Gomoku join serializes its block check after locking the room and user pair', () => {
  const body = bodyFor('dx_gomoku_join_by_code');
  const roomLock = body.indexOf('for update');
  const pairLock = body.indexOf("'dx:block:'");
  const blockedCheck = body.indexOf('dx_are_blocked');
  assert.ok(roomLock >= 0 && roomLock < pairLock && pairLock < blockedCheck);
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /least\(v_room\.player_x,auth\.uid\(\)\)/);
  assert.match(body, /greatest\(v_room\.player_x,auth\.uid\(\)\)/);
});

test('readiness fails closed unless both game join RPCs use the pair lock', () => {
  assert.match(migration, /dx_platform_release_status_v43/);
  assert.match(migration, /game_join_block_locking/);
  assert.match(migration, /'3\.0\.0-alpha\.43'/);
  assert.match(migration, /to_jsonb\(30\)/);
  assert.match(migration, /v_ready := coalesce\(\(v_status->>'ready'\)::boolean,false\) and v_lock_ok/i);
});

test('rollback restores the previous RPC behavior and readiness wrapper', () => {
  assert.match(rollback, /dx_platform_release_status_v43/);
  assert.match(rollback, /dx_game_join_by_code/);
  assert.match(rollback, /dx_gomoku_join_by_code/);
  assert.match(rollback, /commit;/i);
  assert.doesNotMatch(rollback, /'dx:block:'/);
});

test('staging SQL acceptance verifies grants, function ordering and release readiness', () => {
  assert.match(acceptance, /Tic-Tac-Toe join is not serialized with block\/unblock/);
  assert.match(acceptance, /Gomoku join is not serialized with block\/unblock/);
  assert.match(acceptance, /has_function_privilege\('authenticated'/);
  assert.match(acceptance, /game_join_block_locking/);
  assert.ok(runner.includes("'game_block_locking.sql'"));
});
