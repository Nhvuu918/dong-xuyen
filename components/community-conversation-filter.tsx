'use client';

import Link from 'next/link';
import { useState } from 'react';

export type CommunityConversationItem = {
  conversation_id: string;
  kind: string;
  title: string;
  description: string | null;
  last_message_at: string | null;
  last_message_label: string | null;
  last_message_preview: string | null;
  unread_count: number | string;
  member_count: number | string;
};

type FilterTab = 'all' | 'unread' | 'direct' | 'group';

const TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unread', label: 'Chưa đọc' },
  { id: 'direct', label: 'Nhắn riêng' },
  { id: 'group', label: 'Nhóm' },
];

export default function CommunityConversationFilter({
  conversations,
}: {
  conversations: CommunityConversationItem[];
}) {
  const [tab, setTab] = useState<FilterTab>('all');

  const filtered = conversations.filter((c) => {
    if (tab === 'unread') return Number(c.unread_count) > 0;
    if (tab === 'direct') return c.kind === 'direct';
    if (tab === 'group') return c.kind === 'group' || c.kind === 'system';
    return true;
  });

  const unreadTotal = conversations.filter((c) => Number(c.unread_count) > 0).length;

  return (
    <div>
      <div
        role="group"
        aria-label="Lọc cuộc trò chuyện"
        style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}
      >
        {TABS.map((item) => {
          const active = tab === item.id;
          const suffix = item.id === 'unread' && unreadTotal > 0 ? ` (${unreadTotal})` : '';
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              className={active ? 'dx-auth-tab is-active' : 'dx-auth-tab'}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {suffix}
            </button>
          );
        })}
      </div>

      <div className="conversation-list">
        {filtered.map((c) => {
          const unread = Number(c.unread_count);
          return (
            <Link
              className="conversation-row"
              href={`/community/${c.conversation_id}`}
              key={c.conversation_id}
            >
              <span className="conversation-avatar" aria-hidden="true">
                {c.kind === 'system' ? '梨' : c.kind === 'group' ? '群' : '友'}
              </span>
              <span className="conversation-copy">
                <strong>{c.title}</strong>
                <small>
                  {c.last_message_preview ||
                    c.description ||
                    (c.kind === 'system' ? 'Không gian chung của thành viên' : 'Chưa có tin nhắn')}
                </small>
              </span>
              <span className="conversation-meta">
                {unread > 0 ? <b>{unread}</b> : null}
                {c.last_message_at && c.last_message_label ? (
                  <time dateTime={c.last_message_at}>{c.last_message_label}</time>
                ) : null}
                <small>{c.member_count} thành viên</small>
              </span>
            </Link>
          );
        })}
        {conversations.length === 0 && <p>Chưa có cuộc trò chuyện nào.</p>}
        {conversations.length > 0 && filtered.length === 0 && (
          <p className="muted">Không có cuộc trò chuyện nào trong mục này.</p>
        )}
      </div>
    </div>
  );
}
