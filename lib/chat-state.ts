import type { ChatMessage } from './chat-display';
export type Room = {
  conversation_id: string;
  kind: string;
  title: string;
  description: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread_count: number;
  member_count: number;
  peer_locked?: boolean;
  locked_member_ids?: string[];
  lifecycle_version?: string | null;
  other_user_id?: string | null;
  avatar_url?: string | null;
};
export type Member = {
  user_id: string;
  display_name: string;
  role: string;
  avatar_url: string | null;
  last_seen_at: string | null;
};
export type Cursor = { last_read_at: string | null; last_read_message_id: string | null };
export type WindowData = {
  id: string;
  messages: ChatMessage[];
  members: Member[];
  enabled: boolean | null;
  peer: Cursor | null;
};
export type Update = {
  viewer: string;
  rooms: Room[];
  window?: WindowData;
  changes?: ChatMessage[];
  denied?: boolean;
};
export function available(room: Pick<Room, 'kind' | 'other_user_id'>) {
  // Migration 050 suppresses the peer of a blocked or inactive DM, but can
  // still return the conversation row and its last preview.
  return room.kind !== 'direct' || !!room.other_user_id;
}
export function safeMessage(m: ChatMessage): ChatMessage {
  return m.deleted_at ? { ...m, body: 'Tin nhắn đã được thu hồi', reply_to: null } : m;
}
// PostgreSQL orders by timestamptz then UUID. Preserve sub-millisecond precision.
function instant(date: string) {
  const digits = date.match(/\.(\d+)/)?.[1] ?? '';
  return Date.parse(date) * 1000 + Number(digits.padEnd(6, '0').slice(3, 6));
}
export function compare(
  a: Pick<ChatMessage, 'id' | 'created_at'>,
  b: Pick<ChatMessage, 'id' | 'created_at'>,
) {
  return instant(a.created_at) - instant(b.created_at) || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
}
export function seen(m: ChatMessage, peer: Cursor | null) {
  return !!(
    peer?.last_read_at &&
    peer.last_read_message_id &&
    compare(m, { id: peer.last_read_message_id, created_at: peer.last_read_at }) <= 0
  );
}
export function mergeMessages(current: ChatMessage[], updates: ChatMessage[], replace = false) {
  const old = new Map(current.map((m) => [m.id, m]));
  const next = replace ? new Map<string, ChatMessage>() : new Map(old);
  for (const raw of updates) {
    const previous = next.get(raw.id) ?? old.get(raw.id);
    const row = safeMessage(raw);
    const keep =
      previous &&
      (previous.deleted_at ||
        (!row.deleted_at &&
          previous.edited_at &&
          (!row.edited_at || instant(previous.edited_at) > instant(row.edited_at))) ||
        (previous.body === row.body &&
          previous.edited_at === row.edited_at &&
          previous.deleted_at === row.deleted_at &&
          previous.sender_name === row.sender_name &&
          previous.reply_to === row.reply_to));
    next.set(row.id, keep ? previous : row);
  }
  const sorted = [...next.values()].sort(compare).slice(-80);
  return sorted.length === current.length && sorted.every((m, i) => m === current[i]) ? current : sorted;
}
export function unreadStart(rows: ChatMessage[], viewer: string, count: number) {
  if (!count) return '';
  return rows.filter((m) => !m.deleted_at && m.sender_id !== viewer).slice(-count)[0]?.id ?? '';
}
export function sendKey(key: string, shift: boolean, composing: boolean, repeat: boolean, legacy: number) {
  return key === 'Enter' && !shift && !composing && !repeat && legacy !== 229;
}
export function eventKey(change: { room: string; id: string; version: string }) {
  return [change.room, change.id, change.version].join('/');
}
