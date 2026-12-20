'use server';
import { gameMoveError } from '../../lib/game-move-error';

import { authClient } from '../../lib/auth';
import { isCommunityUuid } from '../../lib/community-security';

async function activeGameClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) return null;
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) return null;
  return { client, user };
}

export async function createTicTacToeRoom(mode: 'solo' | 'multiplayer', visibility: 'private' | 'public' = 'private') {
  if (!['solo', 'multiplayer'].includes(mode) || !['private', 'public'].includes(visibility)) return { ok: false as const, error: 'invalid' };
  const active = await activeGameClient();
  if (!active) return { ok: false as const, error: 'auth' };
  const { data, error } = await active.client.rpc('dx_game_create_room', {
    p_game_key: 'tic-tac-toe', p_mode: mode, p_visibility: visibility,
  });
  if (error || !isCommunityUuid(data)) return { ok: false as const, error: 'create_failed' };
  const room = await active.client.rpc('dx_game_room_get', { p_room_id: data });
  if (room.error || !room.data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: room.data };
}

export async function joinTicTacToeRoom(roomCode: string) {
  if (typeof roomCode !== 'string') return { ok: false as const, error: 'invalid_code' };
  const normalized = roomCode.trim().toUpperCase();
  if (!/^[A-F0-9]{12}$/.test(normalized)) return { ok: false as const, error: 'invalid_code' };
  const active = await activeGameClient();
  if (!active) return { ok: false as const, error: 'auth' };
  const joined = await active.client.rpc('dx_game_join_by_code', { p_room_code: normalized });
  if (joined.error || !isCommunityUuid(joined.data)) return { ok: false as const, error: 'join_failed' };
  const room = await active.client.rpc('dx_game_room_get', { p_room_id: joined.data });
  if (room.error || !room.data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: room.data };
}

export async function loadTicTacToeRoom(roomId: string) {
  if (!isCommunityUuid(roomId)) return { ok: false as const, error: 'invalid_room' };
  const active = await activeGameClient();
  if (!active) return { ok: false as const, error: 'auth' };
  const { data, error } = await active.client.rpc('dx_game_room_get', { p_room_id: roomId });
  if (error || !data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: data };
}

export async function submitTicTacToeMove(roomId: string, cell: number, version: number) {
  if (!isCommunityUuid(roomId) || !Number.isInteger(cell) || cell < 0 || cell > 8 || !Number.isInteger(version) || version < 0) {
    return { ok: false as const, error: 'invalid_move' };
  }
  const active = await activeGameClient();
  if (!active) return { ok: false as const, error: 'auth' };
  const { data, error } = await active.client.rpc('dx_game_play_move', {
    p_room_id: roomId, p_cell: cell, p_expected_version: version,
  });
  if (error || !data) {
    const reason = await gameMoveError(error, async () => {
      const room = await active.client.rpc('dx_game_room_get', { p_room_id: roomId });
      return room.error ? null : room.data?.status;
    });
    return { ok: false as const, error: reason };
  }
  return { ok: true as const, room: data };
}
