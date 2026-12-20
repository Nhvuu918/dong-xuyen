'use server';
import { gameMoveError } from '../../lib/game-move-error';

import { authFetch, sessionAccess } from '../../lib/session-access';
import { authClient } from '../../lib/auth';
import { isCommunityUuid } from '../../lib/community-security';

async function activeGomokuClient() {
  const deadline = AbortSignal.timeout(12000);
  const client = await authClient(true, authFetch(deadline));
  const access = await sessionAccess(client, () => false, deadline);
  if (access === 'unavailable') return { ok:false as const, error:'unavailable' as const };
  if (access !== 'active') return { ok:false as const, error:'auth' as const };
  return { ok:true as const, client };
}

export async function createGomokuRoom(visibility: 'private' | 'public' = 'private') {
  if (!['private', 'public'].includes(visibility)) return { ok: false as const, error: 'invalid' };
  const active = await activeGomokuClient();
  if (!active.ok) return active;
  const { data, error } = await active.client.rpc('dx_gomoku_create_room', { p_visibility: visibility });
  if (error || !isCommunityUuid(data)) return { ok: false as const, error: 'create_failed' };
  const room = await active.client.rpc('dx_gomoku_room_get', { p_room_id: data });
  if (room.error || !room.data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: room.data };
}

export async function joinGomokuRoom(roomCode: string) {
  if (typeof roomCode !== 'string') return { ok: false as const, error: 'invalid_code' };
  const normalized = roomCode.trim().toUpperCase();
  if (!/^[A-F0-9]{12}$/.test(normalized)) return { ok: false as const, error: 'invalid_code' };
  const active = await activeGomokuClient();
  if (!active.ok) return active;
  const joined = await active.client.rpc('dx_gomoku_join_by_code', { p_room_code: normalized });
  if (joined.error || !isCommunityUuid(joined.data)) return { ok: false as const, error: 'join_failed' };
  const room = await active.client.rpc('dx_gomoku_room_get', { p_room_id: joined.data });
  if (room.error || !room.data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: room.data };
}

export async function loadGomokuRoom(roomId: string) {
  if (!isCommunityUuid(roomId)) return { ok: false as const, error: 'invalid_room' };
  const active = await activeGomokuClient();
  if (!active.ok) return active;
  const { data, error } = await active.client.rpc('dx_gomoku_room_get', { p_room_id: roomId });
  if (error || !data) return { ok: false as const, error: 'load_failed' };
  return { ok: true as const, room: data };
}

export async function submitGomokuMove(roomId: string, cell: number, version: number) {
  if (!isCommunityUuid(roomId) || !Number.isInteger(cell) || cell < 0 || cell > 224 || !Number.isInteger(version) || version < 0) {
    return { ok: false as const, error: 'invalid_move' };
  }
  const active = await activeGomokuClient();
  if (!active.ok) return active;
  const { data, error } = await active.client.rpc('dx_gomoku_play_move', {
    p_room_id: roomId, p_cell: cell, p_expected_version: version,
  });
  if (error || !data) {
    const reason = await gameMoveError(error, async () => {
      const room = await active.client.rpc('dx_gomoku_room_get', { p_room_id: roomId });
      return room.error ? null : room.data?.status;
    });
    return { ok: false as const, error: reason };
  }
  return { ok: true as const, room: data };
}
