'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Inbox } from './community-conversation-filter';
import { useConversations } from './use-conversations';
import CommunityChat from './community-chat';
import CommunitySync from './community-sync';
import type { Update } from '../lib/chat-state';
import type { SearchData } from './chat-options';

const emptySearch = { query: '', trimmedRawQuery: '', rows: [], error: false };
export default function ChatWorkspace({
  initial,
  search,
  notice,
  notifications,
}: {
  initial: Update;
  search: SearchData;
  notice: { text: string; tone: string } | null;
  notifications: ReactNode;
}) {
  const { viewer, rooms, panel, selected, loading, error, ended, open, accept, read, connection } =
    useConversations(initial);
  const [list, setList] = useState(false);
  const active = rooms.find((r) => r.conversation_id === selected);
  const root = useRef<HTMLDivElement>(null);
  const current = initial.window?.id === selected;
  useEffect(() => {
    const parent = root.current?.closest('main');
    if (!parent) return;
    const size = () => {
      if (innerWidth > 1060) setList(false);
      const box = window.visualViewport;
      const nav = document.querySelector('.dx-rail')?.getBoundingClientRect();
      const offset = innerWidth <= 700 ? (nav?.height ?? 120) : 0;
      parent.style.setProperty('--tea-height', Math.round((box?.height ?? innerHeight) - offset) + 'px');
    };
    size();
    const nav = document.querySelector('.dx-rail');
    const observer = new ResizeObserver(size);
    if (nav) observer.observe(nav);
    window.visualViewport?.addEventListener('resize', size);
    window.addEventListener('resize', size);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener('resize', size);
      window.removeEventListener('resize', size);
    };
  }, []);
  useEffect(() => setList(false), [selected]);
  if (ended)
    return (
      <p role="alert">
        Phiên đã kết thúc. <a href="/login">Đăng nhập lại</a>
      </p>
    );
  return (
    <div ref={root} className="tea-workspace" data-list={list}>
      <aside className="tea-side" aria-label="Hộp thư">
        <div className="tea-brand">
          <Link href="/community">← Cộng đồng</Link>
          {notifications}
        </div>
        <h1>
          Trà Quán <span lang="zh-Hans">东川</span>
        </h1>
        <Inbox
          rooms={rooms}
          active={selected}
          onOpen={(id) => {
            open(id);
            setList(false);
          }}
        />
        <nav className="tea-brand">
          <Link href="/community#tim-ban">Tìm bạn</Link>
          <Link href="/community#tao-nhom">＋ Tạo nhóm</Link>
        </nav>
      </aside>
      <div className="tea-stage">
        <div className="tea-signal">
          <CommunitySync {...connection} />
        </div>
        {error && (
          <div role="alert" className="tea-alert">
            {error}{' '}
            <button type="button" onClick={() => connection.onSync()}>
              Thử lại
            </button>
          </div>
        )}
        {current && notice && (
          <div className="tea-alert" role={notice.tone === 'ok' ? 'status' : 'alert'}>
            {notice.text}
          </div>
        )}
        {panel && active && panel.id === selected ? (
          <CommunityChat
            key={viewer + selected}
            conversationId={selected}
            currentUserId={viewer}
            initialMessages={panel.messages}
            members={panel.members}
            kind={active.kind}
            room={active}
            peer={panel.peer}
            enabled={panel.enabled}
            echoes={connection.echoes}
            search={current ? search : emptySearch}
            accept={accept}
            read={read}
            showList={() => setList(true)}
            hidden={list}
          />
        ) : (
          <div className="tea-wait">
            <button className="tea-back" onClick={() => setList(true)}>
              ← Hội thoại
            </button>
            {loading && (
              <div role="status" className="tea-loading">
                Đang mở cuộc trò chuyện…
              </div>
            )}
            {!loading && <Link href="/community">Quay lại Cộng đồng</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
