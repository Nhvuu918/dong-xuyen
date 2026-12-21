'use client';

import Link from 'next/link';
import { useState } from 'react';
import { matchesMember } from '../lib/chat-sync';
import type { Room } from '../lib/chat-state';
import { AvatarImage } from './avatar-image';
import CommunitySync from './community-sync';
import { useConversations } from './use-conversations';

const tabs = [
  ['all', 'Tất cả'],
  ['unread', 'Chưa đọc'],
  ['direct', 'Riêng'],
  ['group', 'Nhóm'],
];
const time = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const date = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
export function RoomFace({ room }: { room: Room }) {
  return (
    <AvatarImage
      src={room.avatar_url}
      alt=""
      width={44}
      height={44}
      className="tea-face"
      fallbackClassName={'tea-face ' + room.kind}
      fallbackText={room.kind === 'system' ? '梨' : Array.from(room.title.trim())[0] || 'Đ'}
    />
  );
}
export function Inbox({
  rooms,
  active,
  onOpen,
}: {
  rooms: Room[];
  active?: string;
  onOpen?: (id: string) => void;
}) {
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const unread = rooms.filter((c) => c.unread_count > 0).length;
  const filtered = rooms.filter(
    (c) =>
      (tab === 'all' ||
        (tab === 'unread'
          ? c.unread_count > 0
          : tab === 'group'
            ? c.kind !== 'direct'
            : c.kind === 'direct')) &&
      matchesMember({ display_name: c.title, role: '' }, query, ''),
  );
  return (
    <div className="tea-inbox">
      <input
        type="search"
        aria-label="Tìm cuộc trò chuyện"
        placeholder="Tìm người hoặc nhóm…"
        value={query}
        maxLength={100}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('');
        }}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="tea-tabs" role="group" aria-label="Lọc cuộc trò chuyện">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
            {key === 'unread' && unread > 0 ? ' ' + unread : ''}
          </button>
        ))}
      </div>
      <div
        className="conversation-list"
        onKeyDown={(e) => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
          const links = Array.from(e.currentTarget.querySelectorAll('a'));
          const position = links.indexOf(document.activeElement as HTMLAnchorElement);
          e.preventDefault();
          links[
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? links.length - 1
                : position + (e.key === 'ArrowDown' ? 1 : -1)
          ]?.focus();
        }}
      >
        {filtered.map((c) => {
          const last = c.last_message_at && new Date(c.last_message_at);
          return (
            <Link
              prefetch={false}
              className="conversation-row"
              href={'/community/' + c.conversation_id}
              key={c.conversation_id}
              aria-current={active === c.conversation_id ? 'page' : undefined}
              onClick={(e) => {
                if (!onOpen || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onOpen(c.conversation_id);
              }}
            >
              <RoomFace room={c} />
              <span className="conversation-copy">
                <strong>{c.title}{c.peer_locked && <span className="tea-locked">Đã khóa</span>}</strong>
                <small>{c.last_message_preview || c.description || 'Chưa có tin nhắn'}</small>
              </span>
              <span className="conversation-meta">
                {last && (
                  <time dateTime={last.toISOString()} title={date.format(last)}>
                    {time.format(last)}
                  </time>
                )}
                {c.unread_count > 0 && <b aria-label={c.unread_count + ' tin chưa đọc'}>{c.unread_count}</b>}
              </span>
            </Link>
          );
        })}
        {!filtered.length && (
          <p role="status">
            {rooms.length
              ? 'Không có cuộc trò chuyện phù hợp.'
              : 'Tìm một người bạn hoặc tạo nhóm để bắt đầu.'}
          </p>
        )}
      </div>
    </div>
  );
}
export default function CommunityConversationFilter({
  conversations,
  viewer,
}: {
  conversations: Room[];
  viewer: string;
}) {
  const state = useConversations({ rooms: conversations, viewer });
  if (state.ended) return <a href="/login">Phiên đã kết thúc. Đăng nhập lại</a>;
  return (
    <>
      <CommunitySync {...state.connection} label="Đồng bộ cộng đồng" />
      {state.error && <p role="alert">{state.error}</p>}
      <Inbox rooms={state.rooms} />
    </>
  );
}
