'use client';

import { useEffect, useRef, useState } from 'react';
import { readHistory } from '../app/community/actions';
import { matchParts, type ChatMessage } from '../lib/chat-display';

type Cursor = { id: string | null; include: boolean };
const start: Cursor = { id: null, include: false };

export default function ChatHistory({
  room,
  anchor,
  viewer,
  live,
  onJump,
  close,
  onReturnFocus,
}: {
  room: string;
  anchor: Cursor;
  live?: ChatMessage[];
  viewer: string;
  onJump: (id: string) => void;
  close: () => void;
  onReturnFocus?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');
  const [pages, setPages] = useState<Cursor[]>([anchor]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<Awaited<ReturnType<typeof readHistory>>>();
  const [retry, setRetry] = useState(0);
  const cursor = pages[pages.length - 1];
  const lookup = useRef(0);

  const current = new Map(live?.map((row) => [row.id, row]));
  const terms = useRef<string[]>([]);
  const positions = useRef<number[]>([]);
  function handleClose() {
    close();
    if (onReturnFocus) {
      requestAnimationFrame(() => onReturnFocus());
    }
  }

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    searchInput.current?.focus();
    return () => node.close();
  }, []);

  useEffect(() => {
    if (results.current) results.current.scrollTop = positions.current[pages.length - 1] ?? 0;
  }, [cursor, query, pages, page]);

  useEffect(() => {
    const token = ++lookup.current;
    let active = true;
    async function load() {
      try {
        const data = await readHistory(room, cursor.id, query, cursor.include, viewer);
        if (active && token === lookup.current) setPage(data);
      } catch {
        if (active && token === lookup.current) setPage(null);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [room, viewer, cursor, query, retry]);

  function navigate(stack: Cursor[], term = query) {
    terms.current[pages.length - 1] = query;
    positions.current[pages.length - 1] = results.current?.scrollTop ?? 0;
    if (stack.length <= 1 && !stack[0].id && stack[0] === start && stack.length >= pages.length)
      positions.current = [];
    lookup.current++;
    setPage(undefined);
    setQuery(term);
    setPages(stack);
    setRetry((n) => n + 1);
  }

  return (
    <dialog
      className="history"
      ref={dialog}
      aria-labelledby="history-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <div className="history-frame">
        <div className="history-top">
          <h2 id="history-title">{cursor.include ? 'Tin nhắn gốc' : 'Lịch sử trò chuyện'}</h2>
          <button type="button" onClick={handleClose} aria-label="Đóng lịch sử">
            ×
          </button>
        </div>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate([start], input.trim());
          }}
        >
          <input
            ref={searchInput}
            aria-label="Từ khóa tin nhắn"
            type="search"
            maxLength={120}
            value={input}
            placeholder="Tìm trong cuộc trò chuyện"
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit">Tìm</button>
        </form>
        <div className="history-caption">
          <span role="status">
            {page === undefined
              ? 'Đang tải…'
              : !page
                ? 'Không thể tải lịch sử.'
                : query
                  ? 'Kết quả cho “' + query + '”'
                  : cursor.include
                    ? 'Tin gốc và các tin trước đó'
                    : 'Mới nhất trước'}
          </span>
          {(query || pages[0].id) && (
            <button
              type="button"
              onClick={() => {
                setInput('');
                navigate([start], '');
              }}
            >
              Xem tất cả
            </button>
          )}
        </div>
        <div ref={results} className="history-results" tabIndex={0} aria-label="Danh sách tin nhắn">
          {page === null && (
            <button type="button" onClick={() => navigate(pages)}>
              Thử lại
            </button>
          )}
          {page?.items.length === 0 && (
            <p>{query ? 'Không tìm thấy tin nhắn phù hợp.' : 'Đã đến đầu cuộc trò chuyện.'}</p>
          )}
          {page?.items
            .map((item) => current.get(item.id) ?? item)
            .map((m) => (
              <article key={m.id} className={cursor.include && m.id === cursor.id ? 'history-target' : ''}>
                <div>
                  <strong>{m.sender_name}</strong>{' '}
                  <time dateTime={m.created_at} suppressHydrationWarning>
                    {new Date(m.created_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                  </time>
                </div>
                <p>
                  {m.deleted_at ? (
                    <i>Tin nhắn đã được thu hồi</i>
                  ) : (
                    matchParts(m.body, query).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
                  )}
                </p>
                {current.has(m.id) ? (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onJump(m.id);
                    }}
                  >
                    Đến tin nhắn
                  </button>
                ) : (
                  !cursor.include && (
                    <button
                      type="button"
                      onClick={() => navigate([...pages, { id: m.id, include: true }], '')}
                    >
                      Xem ngữ cảnh
                    </button>
                  )
                )}
              </article>
            ))}
        </div>
        <div className="history-nav">
          <button
            type="button"
            disabled={pages.length === 1 || page === undefined}
            onClick={() => navigate(pages.slice(0, -1), terms.current[pages.length - 2])}
          >
            ← Quay lại
          </button>
          <small>Trang {pages.length}</small>
          <button
            type="button"
            disabled={!page?.next}
            onClick={() => page?.next && navigate([...pages, { id: page.next, include: false }])}
          >
            Cũ hơn →
          </button>
        </div>
      </div>
    </dialog>
  );
}
