import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/202612170010_gomoku_achievements.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/rollback/202612170010_gomoku_achievements.rollback.sql', import.meta.url), 'utf8');
const actions = readFileSync(new URL('../app/games/gomoku-actions.ts', import.meta.url), 'utf8');
const adminActions = readFileSync(new URL('../app/studio/games/actions.ts', import.meta.url), 'utf8');
const component = readFileSync(new URL('../components/gomoku-center.tsx', import.meta.url), 'utf8');

test('Gomoku room and move state is server-authoritative and version guarded', () => {
  assert.match(migration, /create table public\.dx_gomoku_rooms/);
  assert.match(migration, /jsonb_array_length\(board\)=225/);
  assert.match(migration, /v_room\.version<>p_expected_version/);
  assert.match(migration, /p_cell not between 0 and 224/);
  assert.match(migration, /for update/);
  assert.match(migration, /dx_private\.dx_gomoku_winner\(v_board,p_cell\)/);
});

test('Gomoku five-in-a-row checks four axes and accepts overlines', () => {
  assert.match(migration, /values \(1,0\),\(0,1\),\(1,1\),\(1,-1\)/);
  assert.match(migration, /if v_count>=5 then return v_mark/);
});

test('Gomoku rooms enforce forced RLS and deny direct client writes', () => {
  for (const table of ['dx_gomoku_rooms','dx_gomoku_join_attempts','dx_gomoku_moves','dx_gomoku_rewards','dx_game_user_stats','dx_game_achievements','dx_game_user_achievements','dx_game_quests','dx_game_user_quests','dx_game_meta_rewards']) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(migration, new RegExp(`alter table public\\.${table} force row level security`));
  }
  assert.match(migration, /revoke all on public\.dx_gomoku_rooms/);
});

test('rewards are idempotent and share the existing daily XP/Coin caps', () => {
  assert.match(migration, /unique\(room_id,user_id\)/);
  assert.match(migration, /v_day\.games_count>=10/);
  assert.match(migration, /greatest\(0,250-v_day\.xp_awarded\)/);
  assert.match(migration, /greatest\(0,80-v_day\.coins_awarded\)/);
  assert.match(migration, /on conflict\(event_key\) do nothing/);
  assert.match(migration, /achievement:'\|\|p_user_id::text/);
  assert.match(migration, /quest:'\|\|p_user_id::text/);
});

test('Tic-Tac-Toe and Gomoku both feed achievements and quests', () => {
  assert.match(migration, /after insert on public\.dx_game_rewards/);
  assert.match(migration, /dx_game_record_completion\(new\.user_id,v_game_key,new\.result\)/);
  assert.match(migration, /perform dx_private\.dx_game_record_completion\(case when v_winner='X'/);
});

test('quest and achievement administration is restricted to the two Admin slots', () => {
  assert.match(migration, /dx_game_admin_update_quest/);
  assert.match(migration, /dx_game_admin_update_achievement/);
  assert.match(migration, /exists\(select 1 from dx_private\.admin_slots where user_id=auth\.uid\(\)\)/);
  assert.match(adminActions, /dx_game_admin_update_quest/);
  assert.match(adminActions, /dx_game_admin_update_achievement/);
});

test('server actions validate UUIDs, room codes and move bounds', () => {
  assert.match(actions, /isCommunityUuid\(roomId\)/);
  assert.match(actions, /\^\[A-F0-9\]\{12\}\$/);
  assert.match(actions, /cell > 224/);
});

test('Gomoku board is accessible and polls the server for opponent moves', () => {
  assert.match(component, /setInterval/);
  assert.match(component, /role="grid"/);
  assert.match(component, /aria-label=\{`Hàng/);
  assert.match(component, /Sao chép lời mời/);
});

test('rollback removes new RPCs, tables and restores the catalog constraint', () => {
  assert.match(rollback, /drop table if exists public\.dx_gomoku_rooms/);
  assert.match(rollback, /drop table if exists public\.dx_game_quests/);
  assert.match(rollback, /check\(game_key in \('tic-tac-toe','memory-pairs'\)\)/);
});
