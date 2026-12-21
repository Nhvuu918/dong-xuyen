import 'server-only';
import type { authClient } from './auth';
import { available, safeMessage, type Room, type Member, type Update } from './chat-state';
import type { ChatMessage } from './chat-display';
type Client = Awaited<ReturnType<typeof authClient>>;
type Photo = { avatar_path?: string | null };
export function photos(client: Client, path?: string | null) {
  return path ? client.storage.from('dx-member-media').getPublicUrl(path).data.publicUrl : null;
}
export function inboxRows(client: Client, rows: (Room & Photo)[]): Room[] {
  return rows.filter(available).map((c) => ({
    conversation_id: c.conversation_id,
    kind: c.kind,
    title: c.title,
    description: c.description,
    last_message_at: c.last_message_at,
    last_message_preview: c.last_message_preview,
    member_count: Number(c.member_count),
    unread_count: Number(c.unread_count),
    other_user_id: c.other_user_id,
    peer_locked: c.kind === 'direct' && c.peer_locked === true,
    locked_member_ids: c.locked_member_ids ?? [],
    lifecycle_version: c.lifecycle_version,
    avatar_url: photos(client, c.avatar_path),
  }));
}

// Both SSR and reconciliation run under the caller's own session and RLS.
// The inbox determines access before any private window is returned.
export async function chatData(
  client: Client,
  viewer: string,
  room: string | null,
  ids: string[] = [],
): Promise<Update | null> {
  const inbox = await client.rpc('dx_chat_inbox');
  if (inbox.error || !Array.isArray(inbox.data)) return null;
  const rooms = inboxRows(client, inbox.data);
  const result = { viewer, rooms };
  if (!room) return result;
  const active = rooms.find((c) => c.conversation_id === room);
  if (!active) return { ...result, denied: true };
  if (ids.length) {
    const delta = await client
      .from('dx_messages')
      .select('id,sender_id,body,reply_to,created_at,edited_at,deleted_at')
      .eq('conversation_id', room)
      .in('id', ids);
    // A missing row can be an RLS-filtered recall. Recover its tombstone via the bounded RPC.
    if (!delta.error && delta.data?.length === ids.length) {
      return { ...result, changes: delta.data.map((m) => safeMessage({ ...m, sender_name: '' })) };
    }
  }
  const [messages, members, settings] = await Promise.all([
    client.rpc('dx_list_messages', { p_conversation_id: room, p_before: null, p_limit: 80 }),
    client.rpc('dx_list_conversation_members', { p_conversation_id: room }),
    client
      .from('dx_conversation_members')
      .select('user_id,notifications_enabled,last_read_at,last_read_message_id')
      .eq('conversation_id', room)
      .in('user_id', active.other_user_id ? [viewer, active.other_user_id] : [viewer]),
  ]);
  if ([messages.error, members.error, settings.error].some((e) => e?.code === '42501')) {
    return { viewer, rooms: rooms.filter((c) => c !== active), denied: true };
  }
  if (messages.error || members.error || !Array.isArray(messages.data) || !Array.isArray(members.data))
    return null;
  const roster: Member[] = members.data.map((m: Member & Photo) => ({
    user_id: m.user_id,
    role: m.role,
    display_name: m.display_name,
    last_seen_at: m.last_seen_at,
    avatar_url: photos(client, m.avatar_path),
  }));
  if (!roster.some((m) => m.user_id === viewer))
    return { viewer, rooms: rooms.filter((c) => c !== active), denied: true };
  const self = settings.data?.find((row) => row.user_id === viewer);
  const other =
    active.kind === 'direct' && settings.data?.find((row) => row.user_id === active.other_user_id);
  return {
    ...result,
    window: {
      id: room,
      messages: (messages.data as ChatMessage[]).map(safeMessage),
      members: roster,
      enabled: self?.notifications_enabled ?? null,
      peer: other
        ? { last_read_at: other.last_read_at, last_read_message_id: other.last_read_message_id }
        : null,
    },
  };
}
