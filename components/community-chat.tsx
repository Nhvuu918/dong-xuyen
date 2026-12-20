'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useReadThrough } from './use-read-through';
import ChatHistory from './chat-history';
import CommunitySync from './community-sync';
import { AvatarImage } from './avatar-image';
import { SubmitButton } from './submit-button';
import { matchesMember, incomingSince } from '../lib/chat-sync';
import { browserStorage } from '../lib/client-privacy';
import {
  transferGroupOwner,
  sendMessage,
  editMessage,
  deleteMessage,
  removeGroupMember,
  setGroupMemberRole,
  reportCommunityItem,
} from '../app/community/actions';
import { papers, safePaper, paperKey, excerpt, type Paper, type ChatMessage as Message } from '../lib/chat-display';
import {
  claimChatDraftTabIdentity,
  CHAT_DRAFT_TAB_SESSION_KEY,
  chatDraftKey,
  listChatDrafts,
  readChatDraft,
  restoreChatDraft,
  saveChatDraft,
  type ChatDraftRecord,
  type ChatDraftTabIdentity,
} from '../lib/chat-drafts';

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DRAFT_DEBOUNCE_MS = 250;

type Member = {
  user_id: string;
  display_name: string;
  quote: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  role: string;
  last_seen_at: string | null;
};

export default function CommunityChat({
  conversationId,
  currentUserId,
  initialMessages,
  members,
  kind,
}: {
  conversationId: string;
  currentUserId: string;
  initialMessages: Message[];
  members: Member[];
  kind: string;
}) {
  const myRole = members.find((m) => m.user_id === currentUserId)?.role ?? 'member';
  const canManage = kind === 'group' && ['owner', 'admin'].includes(myRole);
  const key = paperKey(currentUserId, conversationId);
  const [history, setHistory] = useState<{ id: string | null; include: boolean } | null>(null);
  const [paper, setPaper] = useState<Paper>('plain');
  const [temporary, setTemporary] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftScope, setDraftScope] = useState('');
  const draftScopeKey = currentUserId + ':' + conversationId;
  const draftReady = draftScope === draftScopeKey;
  const [draftKey, setDraftKey] = useState('');
  const [draftTabId, setDraftTabId] = useState('');
  const [draftStorageError, setDraftStorageError] = useState(false);
  const [recoverableDrafts, setRecoverableDrafts] = useState<ChatDraftRecord[]>([]);
  const [reply, setReply] = useState('');
  const [pendingMessageId, setPendingMessageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [term, setTerm] = useState('');
  const [role, setRole] = useState('');
  const [drawerMode, setDrawerMode] = useState<'auto' | 'open' | 'closed'>('auto');
  const [isMobile, setIsMobile] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const drawerOpen = drawerMode === 'auto' ? !isMobile : drawerMode === 'open';
  const visibleMembers = members.filter((m) => matchesMember(m, term, role));
  const [anchor, setAnchor] = useState('');
  const incoming = anchor ? incomingSince(initialMessages, anchor, currentUserId) : 0;
  const previousTail = useRef(initialMessages.at(-1)?.id);
  const list = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const busyRef = useRef(false);
  const historyTriggerRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const follow = useRef(true);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef<{
    draftReady: boolean;
    draftKey: string;
    draftTabId: string;
    draftStorageError: boolean;
    draft: string;
    pendingMessageId: string;
    reply: string;
  }>({
    draftReady: false,
    draftKey: '',
    draftTabId: '',
    draftStorageError: false,
    draft: '',
    pendingMessageId: '',
    reply: '',
  });

  const last = initialMessages.at(-1);
  const end = useReadThrough(currentUserId, conversationId, last?.id, Boolean(history));
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 850px)');
    const syncViewport = () => setIsMobile(mq.matches);
    syncViewport();
    mq.addEventListener('change', syncViewport);
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      mq.removeEventListener('change', syncViewport);
      clearInterval(timer);
    };
  }, []);

  const index = new Map(initialMessages.map((m) => [m.id, m]));
  const faces = new Map(members.map((m) => [m.user_id, m.avatar_url]));
  const target = index.get(reply);
  const replying = target && !target.deleted_at ? target : null;

  useEffect(() => {
    const restore = () => {
      try {
        setPaper(safePaper(localStorage.getItem(key)));
      } catch {
        setTemporary(true);
      }
    };
    restore();
    const changed = (event: StorageEvent) => {
      if (event.key === key || event.key === null) restore();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key]);

  useEffect(() => {
    let active = true;
    let tabIdentity: ChatDraftTabIdentity | null = null;
    setDraftScope('');
    setDraft('');
    setDraftStorageError(false);
    setDraftKey('');
    setDraftTabId('');
    setRecoverableDrafts([]);
    setPendingMessageId('');
    setReply('');
    const session = browserStorage('sessionStorage');
    if (!session) {
      setDraftStorageError(true);
      setDraftScope(draftScopeKey);
      return;
    }
    void claimChatDraftTabIdentity(
      session,
      (name) => new BroadcastChannel(name),
      () => crypto.randomUUID(),
    )
      .then((identity) => {
        if (!active) {
          identity.close();
          return;
        }
        tabIdentity = identity;
        const storageKey = chatDraftKey(currentUserId, conversationId, identity.tabId);
        if (!storageKey) throw new Error('Invalid draft scope');
        setDraftTabId(identity.tabId);
        setDraftKey(storageKey);
        const own = readChatDraft(localStorage, storageKey, currentUserId, conversationId);
        const restoredReply = own?.replyTo ?? '';
        setDraft(own?.body ?? '');
        setReply(restoredReply);
        setPendingMessageId(
          own?.clientMessageId && (own.replyTo ?? null) === (restoredReply || null)
            ? own.clientMessageId
            : own?.body
              ? crypto.randomUUID()
              : '',
        );
        setRecoverableDrafts(listChatDrafts(localStorage, currentUserId, conversationId, identity.tabId));
        setDraftStorageError(false);
        setDraftScope(draftScopeKey);
      })
      .catch(() => {
        if (!active) return;
        setDraftStorageError(true);
        setDraftScope(draftScopeKey);
      });
    return () => {
      active = false;
      tabIdentity?.close();
    };
  }, [currentUserId, conversationId, draftScopeKey]);

  const flushDraftSave = useCallback((leaving = false) => {
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    const state = latestDraftRef.current;
    if (!state.draftReady || !state.draftKey || !state.draftTabId || state.draftStorageError) return;
    const pendingMessageId = state.pendingMessageId;
    try {
      // Logout clears the tab key. Never recreate private data during teardown.
      if (sessionStorage.getItem(CHAT_DRAFT_TAB_SESSION_KEY) !== state.draftTabId) return;
      const saved = saveChatDraft(localStorage, state.draftKey, {
        version: 1,
        userId: currentUserId,
        conversationId,
        tabId: state.draftTabId,
        body: state.draft,
        updatedAt: Date.now(),
        ...(pendingMessageId ? {clientMessageId:pendingMessageId} : {}),
        replyTo: state.reply || null,
      });
      if (leaving) return;
      if (!saved) setDraftStorageError(true);
      setRecoverableDrafts(listChatDrafts(localStorage, currentUserId, conversationId, state.draftTabId));
    } catch {
      if (!leaving) setDraftStorageError(true);
    }
  }, [currentUserId, conversationId]);

  useEffect(() => {
    latestDraftRef.current = {
      draftReady,
      draftKey,
      draftTabId,
      draftStorageError,
      draft,
      pendingMessageId,
      reply,
    };
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = null;
    if (!draftReady || !draftKey || !draftTabId || draftStorageError) return;
    draftTimerRef.current = setTimeout(() => {
      draftTimerRef.current = null;
      flushDraftSave();
    }, DRAFT_DEBOUNCE_MS);
  }, [
    draft,
    draftReady,
    draftKey,
    draftTabId,
    draftStorageError,
    pendingMessageId,
    reply,
    flushDraftSave,
  ]);

  useEffect(() => {
    // App Router navigation unmounts the composer without a beforeunload event.
    const savePending = () => {
      if (draftTimerRef.current) flushDraftSave(true);
    };
    window.addEventListener('beforeunload', savePending);
    window.addEventListener('pagehide', savePending);
    return () => {
      window.removeEventListener('beforeunload', savePending);
      window.removeEventListener('pagehide', savePending);
      savePending();
    };
  }, [flushDraftSave]);

  useEffect(() => {
    if (!draftReady || !draftTabId) return;
    const changed = (event: StorageEvent) => {
      const prefix = `dx.chat.draft.v1.${currentUserId}.${conversationId}.`;
      if (event.key === null || event.key.startsWith(prefix)) {
        try {
          setRecoverableDrafts(listChatDrafts(localStorage, currentUserId, conversationId, draftTabId));
        } catch {
          setDraftStorageError(true);
        }
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [draftReady, draftTabId, currentUserId, conversationId]);

  function choose(value: string) {
    const next = safePaper(value);
    setPaper(next);
    try {
      if (next === 'plain') localStorage.removeItem(key);
      else localStorage.setItem(key, next);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  function bottom() {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
    follow.current = true;
    setAnchor('');
  }

  useEffect(() => {
    const previous = previousTail.current;
    previousTail.current = last?.id;
    if (follow.current) bottom();
    else if (previous && last && previous !== last.id) setAnchor((old) => old || previous);
  }, [last?.id, last?.sender_id, currentUserId]);

  function recoverDraft(record: ChatDraftRecord) {
    if (!draftKey || !draftTabId || draft.trim()) return;
    try {
      if (restoreChatDraft(localStorage,record,draftKey,draftTabId)) {
        const restoredReply = record.replyTo ?? '';
        setDraft(record.body);
        setReply(restoredReply);
        setPendingMessageId(
          record.clientMessageId && (record.replyTo ?? null) === (restoredReply || null)
            ? record.clientMessageId
            : crypto.randomUUID(),
        );
        setRecoverableDrafts(listChatDrafts(localStorage, currentUserId, conversationId, draftTabId));
      }
    } catch {
      setDraftStorageError(true);
    }
  }

  function openHistory(next: { id: string | null; include: boolean }, trigger?: HTMLElement | null) {
    lastTriggerRef.current = trigger ?? historyTriggerRef.current;
    setHistory(next);
  }

  async function submit(form: FormData) {
    if (busyRef.current || busy || !navigator.onLine || !draft.trim()) return;
    busyRef.current = true;
    const messageUuid = pendingMessageId || crypto.randomUUID();
    if (!pendingMessageId) {
      setPendingMessageId(messageUuid);
      form.set('client_message_id', messageUuid);
      latestDraftRef.current.pendingMessageId = messageUuid;
    }
    flushDraftSave();
    setBusy(true);
    setError('');
    try {
      const result = await sendMessage(form);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      latestDraftRef.current.draft = '';
      latestDraftRef.current.pendingMessageId = '';
      latestDraftRef.current.reply = '';
      setDraft('');
      setPendingMessageId('');
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          setDraftStorageError(true);
        }
      }
      setReply('');
      bottom();
    } catch {
      setError('Chưa xác nhận được kết quả gửi. Hãy kiểm tra tin mới nhất trước khi gửi lại.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const charCount = [...draft].length;

  return (
    <div className="chat-shell">
      <section className="chat-main" aria-label="Tin nhắn">
        <div className="chat-bar">
          <CommunitySync userId={currentUserId} conversationId={conversationId} />
          <button
            ref={historyTriggerRef}
            className="open-history"
            type="button"
            onClick={(e) => openHistory({ id: null, include: false }, e.currentTarget)}
          >
            Tìm tin nhắn
          </button>
          <label>
            Nền{' '}
            <select
              aria-label="Nền cuộc trò chuyện"
              value={paper}
              onChange={(e) => choose(e.target.value)}
            >
              {Object.entries(papers).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {history && (
          <ChatHistory
            room={conversationId}
            anchor={history}
            live={initialMessages}
            close={() => setHistory(null)}
            onReturnFocus={() => {
              const targetEl =
                lastTriggerRef.current && lastTriggerRef.current.isConnected
                  ? lastTriggerRef.current
                  : historyTriggerRef.current;
              targetEl?.focus();
            }}
          />
        )}
        {temporary && (
          <small role="status" className="dx-status-banner is-info">
            Trình duyệt không cho lưu nền. Lựa chọn chỉ áp dụng trên trang này.
          </small>
        )}
        <div
          className="message-list"
          data-paper={paper}
          role="log"
          tabIndex={0}
          aria-label="Lịch sử tin nhắn"
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            if (follow.current) setAnchor('');
          }}
        >
          {initialMessages.length >= 80 && (
            <button
              type="button"
              className="older-link"
              onClick={(e) => openHistory({ id: initialMessages[0].id, include: false }, e.currentTarget)}
            >
              Xem tin cũ hơn ↑
            </button>
          )}
          {initialMessages.map((m) => {
            const mine = m.sender_id === currentUserId;
            const quoted = m.reply_to ? index.get(m.reply_to) : undefined;
            const withinEditWindow =
              nowMs === null ? true : nowMs - new Date(m.created_at).getTime() < EDIT_WINDOW_MS;
            const senderInitial = [...(m.sender_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨';

            return (
              <div className={'chat-row' + (mine ? ' own' : '')} key={m.id}>
                <Link className="face-link" aria-label={'Hồ sơ ' + m.sender_name} href={'/members/' + m.sender_id}>
                  <AvatarImage
                    src={faces.get(m.sender_id)}
                    alt=""
                    fallbackText={senderInitial}
                    className="chat-face"
                    width={38}
                    height={38}
                  />
                </Link>
                <article className={'chat-message' + (mine ? ' mine' : '')} tabIndex={-1} id={'msg-' + m.id}>
                  <div className="bubble-head">
                    <strong>{mine ? 'Bạn' : m.sender_name}</strong>
                    <time dateTime={m.created_at} suppressHydrationWarning>
                      {new Date(m.created_at).toLocaleString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </time>
                  </div>
                  {m.deleted_at ? (
                    <p className="muted">
                      <i>Tin nhắn đã được thu hồi</i>
                    </p>
                  ) : (
                    <>
                      {m.reply_to && (
                        <button
                          className="chat-quote"
                          type="button"
                          onClick={(e) =>
                            quoted
                              ? document.getElementById('msg-' + m.reply_to)?.focus()
                              : openHistory({ id: m.reply_to, include: true }, e.currentTarget)
                          }
                        >
                          {quoted && !quoted.deleted_at && <b>{quoted.sender_name} · </b>}
                          {quoted ? excerpt(quoted) : 'Mở tin nhắn gốc ↗'}
                        </button>
                      )}
                      <p>{m.body}</p>
                      {m.edited_at && <small>Đã chỉnh sửa</small>}
                      <div className="message-tools">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setReply(m.id);
                            if (pendingMessageId) {
                              setPendingMessageId(crypto.randomUUID());
                            }
                            editor.current?.focus();
                          }}
                        >
                          Trả lời
                        </button>
                        {mine && withinEditWindow && (
                          <>
                            <details key={m.edited_at ?? m.id}>
                              <summary>Sửa</summary>
                              <form
                                action={editMessage}
                                onSubmit={(e) => {
                                  const bodyField = e.currentTarget.elements.namedItem(
                                    'body',
                                  ) as HTMLTextAreaElement | null;
                                  if (bodyField && !bodyField.value.trim()) {
                                    e.preventDefault();
                                    bodyField.setCustomValidity(
                                      'Nội dung tin nhắn không được để trống.',
                                    );
                                    bodyField.reportValidity();
                                    bodyField.focus();
                                  }
                                }}
                              >
                                <input type="hidden" name="conversation_id" value={conversationId} />
                                <input type="hidden" name="message_id" value={m.id} />
                                <textarea
                                  key={m.edited_at ?? m.id}
                                  name="body"
                                  aria-label="Sửa tin nhắn"
                                  defaultValue={m.body}
                                  maxLength={4000}
                                  required
                                  onChange={(e) => e.currentTarget.setCustomValidity('')}
                                />
                                <SubmitButton pendingText="Đang lưu…">Lưu</SubmitButton>
                              </form>
                            </details>
                            <details className="dx-inline-confirm">
                              <summary>Thu hồi</summary>
                              <form action={deleteMessage}>
                                <input type="hidden" name="conversation_id" value={conversationId} />
                                <input type="hidden" name="message_id" value={m.id} />
                                <SubmitButton pendingText="Đang thu hồi…">Xác nhận thu hồi</SubmitButton>
                              </form>
                            </details>
                          </>
                        )}
                        {mine && nowMs !== null && !withinEditWindow && (
                          <small className="muted">Đã quá 15 phút để sửa/thu hồi</small>
                        )}
                        {!mine && (
                          <details className="dx-inline-confirm">
                            <summary>Báo cáo</summary>
                            <form action={reportCommunityItem} className="community-form">
                              <input type="hidden" name="target_type" value="message" />
                              <input type="hidden" name="target_id" value={m.id} />
                              <label>
                                Lý do
                                <select name="reason">
                                  <option>Spam</option>
                                  <option>Quấy rối</option>
                                  <option>Nội dung không phù hợp</option>
                                  <option>Giả mạo</option>
                                  <option>Khác</option>
                                </select>
                              </label>
                              <label>
                                Chi tiết
                                <textarea
                                  name="details"
                                  rows={2}
                                  maxLength={1000}
                                  placeholder="Mô tả thêm (không bắt buộc)"
                                />
                              </label>
                              <SubmitButton pendingText="Đang gửi…">Gửi báo cáo</SubmitButton>
                            </form>
                          </details>
                        )}
                      </div>
                    </>
                  )}
                </article>
              </div>
            );
          })}
          {!initialMessages.length && (
            <div className="empty-chat">
              <span>梨</span>
              <p>Cuộc trò chuyện bắt đầu từ đây.</p>
            </div>
          )}
          <div ref={end} className="read-marker" aria-hidden="true" />
        </div>
        {incoming !== 0 && (
          <button type="button" className="chat-jump" onClick={bottom} aria-live="polite">
            {incoming === null ? 'Về tin mới nhất' : incoming + ' tin nhắn mới'} ↓
          </button>
        )}
        {reply && (
          <div className="reply-preview">
            <span>
              {replying ? (
                <>
                  <b>Trả lời {replying.sender_name}</b> · {excerpt(replying)}
                </>
              ) : (
                'Tin nhắn gốc nằm ngoài phần đang xem. Vẫn có thể gửi hoặc bỏ trích dẫn.'
              )}
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label="Bỏ trích dẫn"
              onClick={() => {
                setReply('');
                if (pendingMessageId) {
                  setPendingMessageId(crypto.randomUUID());
                }
              }}
            >
              ×
            </button>
          </div>
        )}
        {offline && (
          <p className="offline-draft dx-status-banner is-info" role="status">
            Mất kết nối. Bạn vẫn có thể soạn tin. Khi có mạng, hãy nhấn Gửi.
          </p>
        )}
        {draftStorageError && (
          <p className="draft-storage-warning dx-status-banner is-info" role="status">
            Không thể lưu bản nháp trên thiết bị này. Hãy giữ trang mở để tránh mất nội dung.
          </p>
        )}
        {!draftStorageError && recoverableDrafts.length > 0 && (
          <div className="draft-recovery" role="status">
            <span>
              {draft.trim()
                ? 'Hãy gửi hoặc xóa bản nháp hiện tại trước khi khôi phục.'
                : `Có ${recoverableDrafts.length} bản nháp từ phiên trò chuyện khác.`}
            </span>
            <button
              type="button"
              disabled={Boolean(draft.trim())}
              onClick={() => recoverDraft(recoverableDrafts[0])}
            >
              Khôi phục bản nháp mới nhất
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="dx-status-banner is-error chat-send-error">
            <span>{error}</span>
            {draft.trim() && !offline && (
              <button
                type="button"
                className="button-subtle"
                disabled={busy}
                onClick={() => formRef.current?.requestSubmit()}
              >
                Thử lại
              </button>
            )}
          </div>
        )}
        <form ref={formRef} action={submit} className="chat-composer">
          <input type="hidden" name="conversation_id" value={conversationId} />
          <input type="hidden" name="reply_to" value={reply || ''} />
          <input type="hidden" name="client_message_id" value={pendingMessageId} />
          <textarea
            name="body"
            ref={editor}
            value={draftReady ? draft : ''}
            readOnly={busy || !draftReady}
            onChange={(e) => {
              const nextValue = e.target.value;
              setDraft(nextValue);
              if (!nextValue.trim()) {
                setPendingMessageId('');
              } else if (!pendingMessageId) {
                setPendingMessageId(crypto.randomUUID());
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (!busy && draftReady && !offline && draft.trim()) {
                  e.currentTarget.form?.requestSubmit();
                }
              }
            }}
            required
            maxLength={4000}
            rows={2}
            placeholder={draftReady ? 'Viết tin nhắn… (Ctrl/Cmd+Enter để gửi)' : 'Đang khôi phục bản nháp…'}
            aria-label="Nội dung tin nhắn"
          />
          <div className="chat-composer-actions">
            <span className="dx-char-count" aria-live="polite">
              {charCount}/4000
            </span>
            <button type="submit" disabled={busy || !draftReady || offline || !draft.trim()}>
              {busy ? 'Đang gửi…' : 'Gửi'}
            </button>
          </div>
        </form>
      </section>
      <aside className="chat-members">
        <details
          className="dx-member-drawer"
          data-drawer={drawerMode}
          open={drawerOpen}
          onToggle={(e) => {
            const isOpen = e.currentTarget.open;
            if (isOpen !== drawerOpen) {
              setDrawerMode(isOpen ? 'open' : 'closed');
            }
          }}
        >
          <summary>{kind === 'direct' ? 'Thành viên' : `Thành viên (${members.length})`}</summary>
          {kind !== 'direct' && (
            <div className="member-filter">
              <input
                type="search"
                aria-label="Tìm thành viên trong nhóm"
                placeholder="Tìm theo tên…"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
              {kind === 'group' && (
                <select aria-label="Lọc vai trò" value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">Mọi vai trò</option>
                  <option value="owner">Chủ nhóm</option>
                  <option value="admin">Quản trị viên</option>
                  <option value="member">Thành viên</option>
                </select>
              )}
              {(term || role) && (
                <button
                  type="button"
                  className="button-subtle"
                  onClick={() => {
                    setTerm('');
                    setRole('');
                  }}
                >
                  Xóa lọc · {visibleMembers.length} kết quả
                </button>
              )}
            </div>
          )}
          {visibleMembers.map((m) => (
            <div className="chat-member" key={m.user_id}>
              <AvatarImage
                src={m.avatar_url}
                alt=""
                fallbackText={[...(m.display_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨'}
                className="member-avatar-image"
                fallbackClassName="member-avatar"
                width={40}
                height={40}
              />
              <span>
                <strong>
                  <Link href={`/members/${m.user_id}`}>{m.display_name}</Link>
                </strong>
                <small>
                  {m.role === 'owner'
                    ? 'Chủ nhóm'
                    : m.role === 'admin'
                      ? 'Quản trị viên'
                      : 'Thành viên'}{' '}
                  ·{' '}
                  {m.last_seen_at &&
                  nowMs !== null &&
                  nowMs - new Date(m.last_seen_at).getTime() < 120000
                    ? 'Đang hoạt động'
                    : 'Ngoại tuyến'}
                </small>
              </span>
              {canManage &&
                myRole === 'owner' &&
                m.user_id !== currentUserId &&
                m.role !== 'owner' && (
                  <form key={m.role} action={setGroupMemberRole} className="member-role-form">
                    <input type="hidden" name="conversation_id" value={conversationId} />
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <select
                      name="role"
                      defaultValue={m.role}
                      aria-label={`Vai trò của ${m.display_name}`}
                    >
                      <option value="member">Thành viên</option>
                      <option value="admin">Quản trị nhóm</option>
                    </select>
                    <SubmitButton className="button-subtle member-remove" pendingText="Đang lưu…">
                      Lưu
                    </SubmitButton>
                  </form>
                )}
              {canManage && m.user_id !== currentUserId && m.role !== 'owner' && (
                <details className="dx-inline-confirm">
                  <summary className="button-subtle member-remove">Gỡ</summary>
                  <form action={removeGroupMember}>
                    <input type="hidden" name="conversation_id" value={conversationId} />
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <SubmitButton className="button-subtle member-remove" pendingText="Đang gỡ…">
                      Xác nhận gỡ
                    </SubmitButton>
                  </form>
                </details>
              )}
              {kind === 'group' && myRole === 'owner' && m.user_id !== currentUserId && (
                <details className="owner-transfer">
                  <summary>Bàn giao quyền chủ nhóm</summary>
                  <form action={transferGroupOwner}>
                    <input type="hidden" name="conversation_id" value={conversationId} />
                    <input type="hidden" name="successor" value={m.user_id} />
                    <label>
                      <input type="checkbox" required name="confirmed" value={m.user_id} /> Trao quyền
                      cho {m.display_name}. Tôi sẽ trở thành quản trị viên và cần chủ mới bàn giao
                      lại nếu muốn lấy lại quyền.
                    </label>
                    <SubmitButton pendingText="Đang bàn giao…">Xác nhận bàn giao</SubmitButton>
                  </form>
                </details>
              )}
            </div>
          ))}
          {visibleMembers.length === 0 && (
            <p className="muted chat-members-empty">Không tìm thấy thành viên phù hợp.</p>
          )}
        </details>
      </aside>
    </div>
  );
}
