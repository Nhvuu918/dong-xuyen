import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/202612170009_game_center.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/rollback/202612170009_game_center.rollback.sql', import.meta.url), 'utf8');
const actions = readFileSync(new URL('../app/games/actions.ts', import.meta.url), 'utf8');

test('seeds two game types with solo and multiplayer capability metadata', () => {
  assert.match(migration, /'tic-tac-toe'.*true,true,true,true/s);
  assert.match(migration, /'memory-pairs'.*true,true,false,false/s);
});

test('all game state and wallet tables enforce forced RLS', () => {
  for (const table of ['dx_game_catalog','dx_game_rooms','dx_game_join_attempts','dx_game_moves','dx_game_wallets','dx_game_rewards','dx_game_reward_daily']) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(migration, new RegExp(`alter table public\\.${table} force row level security`));
  }
});

test('clients cannot write directly to game tables', () => {
  assert.match(migration, /revoke all on public\.dx_game_catalog,public\.dx_game_rooms,public\.dx_game_join_attempts,public\.dx_game_moves,public\.dx_game_wallets,public\.dx_game_rewards,public\.dx_game_reward_daily from public,anon,authenticated/);
});

test('room moves are server validated and optimistic-version guarded', () => {
  assert.match(migration, /v_room\.version<>p_expected_version/);
  assert.match(migration, /p_cell is null or p_expected_version is null or p_cell not between 0 and 8/);
  assert.match(migration, /if v_room\.board->p_cell<>'null'::jsonb/);
  assert.match(migration, /if v_room\.current_turn<>v_mark/);
});

test('solo player is allowed while non-members are denied', () => {
  assert.match(migration, /v_room\.player_x<>auth\.uid\(\) and v_room\.player_o is distinct from auth\.uid\(\)/);
});

test('reward ledger is idempotent and daily capped', () => {
  assert.match(migration, /unique\(room_id,user_id\)/);
  assert.match(migration, /v_day\.games_count>=10/);
  assert.match(migration, /greatest\(0,250-v_day\.xp_awarded\)/);
  assert.match(migration, /greatest\(0,80-v_day\.coins_awarded\)/);
});

test('room code joins are rate limited and use a 48-bit code', () => {
  assert.ok(migration.includes("room_code ~ '^[A-F0-9]{12}$'"));
  assert.match(migration, /v_recent>=10/);
  assert.match(migration, /interval '15 minutes'/);
  assert.match(migration, /c.enabled and c.multiplayer_enabled/);
  assert.match(migration, /substr\(replace\(v_id::text,'-',''\),1,12\)/);
});

test('admin game settings require the two-seat admin table', () => {
  assert.match(migration, /exists\(select 1 from dx_private\.admin_slots where user_id=auth\.uid\(\)\)/);
  assert.match(migration, /dx_game_admin_update_config/);
});

test('server actions validate room IDs, room codes and move bounds', () => {
  assert.match(actions, /isCommunityUuid\(roomId\)/);
  assert.match(actions, /\^\[A-F0-9\]\{12\}\$/);
  assert.match(actions, /cell < 0 \|\| cell > 8/);
});

test('practice game cannot be enabled as multiplayer or issue rewards', () => {
  assert.match(migration, /p_game_key='memory-pairs' and p_multiplayer_enabled/);
  assert.match(migration, /not v_ranked and \(p_reward_xp<>0 or p_reward_coins<>0\)/);
});

test('rollback removes the game functions and tables', () => {
  assert.match(rollback, /drop table if exists public\.dx_game_rooms/);
  assert.match(rollback, /drop table if exists public\.dx_game_wallets/);
  assert.match(rollback, /drop function if exists public\.dx_game_play_move/);
});
