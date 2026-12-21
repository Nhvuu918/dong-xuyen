'use client';

import Link from 'next/link';
import { useLayoutEffect, useCallback, useEffect, useRef, useState } from 'react';
import { useReadThrough } from './use-read-through';
import ChatHistory from './chat-history';
import { RoomFace } from './community-conversation-filter';
import ChatOptions, { type SearchData } from './chat-options';
import { seen, sendKey, unreadStart, type Cursor, type Member, type Room } from '../lib/chat-state';
import { AvatarImage } from './avatar-image';
import { SubmitButton } from './submit-button';
import { matchesMember, incomingSince } from '../lib/chat-sync';
import { browserStorage } from '../lib/client-privacy';
import {
  transferGroupOwner,
  sendMessage,
  editMessage as saveEdit,
  deleteMessage as revoke,
  removeGroupMember,
  setGroupMemberRole,
  reportCommunityItem,
} from '../app/community/actions';
import {
  papers,
  safePaper,
  paperKey,
  excerpt,
  type Paper,
  type ChatMessage as Message,
} from '../lib/chat-display';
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

const dayFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const clockFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DRAFT_DEBOUNCE_MS = 250;

export default function CommunityChat({
  conversationId,
  currentUserId,
  initialMessages,
  members,
  kind,
  echoes,
  room,
  peer,
  enabled,
  search,
  accept,
  read,
  showList,
  hidden,
}: {
  conversationId: string;
  currentUserId: string;
  initialMessages: Message[];
  members: Member[];
  kind: string;
  room: Room;
  peer: Cursor | null;
  enabled: boolean | null;
  search: SearchData;
  accept: (room: string, message?: Message) => void;
  echoes: Set<string>;
  read: (room: string, through: string) => void;
  showList: () => void;
  hidden: boolean;
}) {
  const locked = kind === 'direct' && room.peer_locked === true;
  const lockedIds = new Set(room.locked_member_ids);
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
  const [nowMs, setNowMs] = useState<number | null>(null);

  const visibleMembers = members.filter((m) => matchesMember(m, term, role));
  const [anchor, setAnchor] = useState('');
  const incoming = anchor ? incomingSince(initialMessages, anchor, currentUserId) : 0;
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
  const [drawer, setDrawer] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const awaiting = useRef(false);
  function restoreState(record?: ChatDraftRecord | null) {
    awaiting.current = !!record?.awaitingReceipt;
    setUncertain(awaiting.current);
    if (awaiting.current) setError('Chưa xác nhận tin nhắn. Thử lại để kiểm tra biên nhận.');
  }
  const through = last?.created_at;
  const onRead = useCallback(() => {
    if (through) read(conversationId, through);
  }, [through, read, conversationId]);
  const end = useReadThrough(
    currentUserId,
    conversationId,
    last?.id,
    Boolean(history) || drawer || hidden,
    onRead,
  );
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
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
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
    const probe = new AbortController();
    void claimChatDraftTabIdentity(
      session,
      (name) => new BroadcastChannel(name),
      () => crypto.randomUUID(),
      undefined,
      probe.signal,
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
        restoreState(own);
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
      probe.abort();
      tabIdentity?.close();
    };
  }, [currentUserId, conversationId, draftScopeKey]);

  const flushDraftSave = useCallback(
    (leaving = false) => {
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
          ...(pendingMessageId ? { clientMessageId:pendingMessageId } : {}),
          awaitingReceipt: awaiting.current,
          replyTo: state.reply || null,
        });
        if (leaving) return;
        if (!saved) setDraftStorageError(true);
        setRecoverableDrafts(listChatDrafts(localStorage, currentUserId, conversationId, state.draftTabId));
      } catch {
        if (!leaving) setDraftStorageError(true);
      }
    },
    [currentUserId, conversationId],
  );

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
  }, [draft, draftReady, draftKey, draftTabId, draftStorageError, pendingMessageId, reply, flushDraftSave]);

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

  function recoverDraft(record: ChatDraftRecord) {
    if (!draftKey || !draftTabId || draft.trim()) return;
    try {
      if (restoreChatDraft(localStorage,record,draftKey,draftTabId)) {
        restoreState(record);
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

  const alive = useRef(true);
  const [more, setMore] = useState('');
  const [mutation, setMutation] = useState('');
  const [mutationError, setMutationError] = useState('');
  const changing = useRef(false);
  const [emoji, setEmoji] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const options = useRef<HTMLDialogElement>(null);

  const [unread] = useState(() => unreadStart(initialMessages, currentUserId, room.unread_count));
  const atTop = useRef<{ id: string; offset: number } | null>(null);
  const rowScroll = () => {
    const pane = list.current;
    if (!pane) return;
    follow.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 48;
    if (follow.current) {
      setAnchor('');
      atTop.current = null;
      return;
    }
    const top = pane.getBoundingClientRect().top;
    const first = Array.from(pane.querySelectorAll('article[id]')).find(
      (el) => el.getBoundingClientRect().bottom > top,
    );
    if (first) atTop.current = { id: first.id, offset: first.getBoundingClientRect().top - top };
    setAnchor((old) => old || last?.id || '');
  };
  useLayoutEffect(() => {
    const pane = list.current;
    if (!pane || hidden) return;
    if (follow.current) bottom();
    else if (atTop.current) {
      const node = document.getElementById(atTop.current.id);
      if (node)
        pane.scrollTop +=
          node.getBoundingClientRect().top - pane.getBoundingClientRect().top - atTop.current.offset;
    }
  }, [initialMessages, busy, uncertain, hidden, more, emoji, reply]);
  useEffect(() => {
    alive.current = true;
    const observer = new ResizeObserver(() => {
      if (follow.current && !hidden) bottom();
    });
    if (list.current) observer.observe(list.current);
    return () => {
      alive.current = false;
      observer.disconnect();
    };
  }, [hidden]);
  useLayoutEffect(() => {
    const field = editor.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = Math.min(132, field.scrollHeight + 2) + 'px';
  }, [draft, draftReady, busy, hidden]);
  useEffect(() => {
    if (search.trimmedRawQuery) {
      options.current?.showModal();
      setDrawer(true);
    }
  }, [search.trimmedRawQuery]);
  function jump(id: string) {
    requestAnimationFrame(() => {
      const node = document.getElementById('msg-' + id);
      node?.focus({ preventScroll: true });
      node?.scrollIntoView({ block: 'center' });
    });
  }
  function changeDraft(next: string, quote = reply) {
    if (busyRef.current) return;
    const changed = awaiting.current && (next.trim() !== draft.trim() || quote !== reply);
    if (changed) {
      awaiting.current = false;
      setUncertain(false);
      setError('');
    }
    const key = next.trim() ? (!pendingMessageId || changed ? crypto.randomUUID() : pendingMessageId) : '';
    setDraft(next);
    setPendingMessageId(key);
    setReply(quote);
    Object.assign(latestDraftRef.current, { draft: next, pendingMessageId: key, reply: quote });
  }
  async function submit(form: FormData) {
    if (busyRef.current || busy || locked || !navigator.onLine || !draft.trim() || !draftReady || composing.current)
      return;
    busyRef.current = true;
    const messageUuid = pendingMessageId || crypto.randomUUID();
    const retry = awaiting.current;
    echoes.add(messageUuid);
    setPendingMessageId(messageUuid);
    form.set('client_message_id', messageUuid);
    form.set('body', draft);
    form.set('viewer', currentUserId);
    latestDraftRef.current.pendingMessageId = messageUuid;
    awaiting.current = true;
    flushDraftSave();
    setBusy(true);
    setError('');
    setEmoji(false);
    follow.current = true;
    const attempt = async (checkOnly: boolean) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          sendMessage(form, checkOnly),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), 12000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      let result;
      try {
        if (retry) result = await attempt(true);
        if ((!result || (!result.ok && result.missing)) && alive.current) result = await attempt(false);
      } catch {
        if (!alive.current) return;
        result = await attempt(true);
      }
      if (!alive.current || !result) return;
      if (!result.ok) {
        setUncertain(true);
        setError(result.message);
        accept(conversationId);
        return;
      }
      accept(conversationId, result.row);
      awaiting.current = false;
      setUncertain(false);
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      latestDraftRef.current.draft = '';
      latestDraftRef.current.pendingMessageId = '';
      latestDraftRef.current.reply = '';
      setDraft('');
      setPendingMessageId('');
      setReply('');
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          setDraftStorageError(true);
        }
      }
      requestAnimationFrame(() => editor.current?.focus({ preventScroll: true }));
    } catch {
      if (alive.current) {
        setUncertain(true);
        setError('Chưa xác nhận được tin nhắn. Thử lại sẽ đối chiếu cùng mã gửi.');
        accept(conversationId);
      }
    } finally {
      echoes.delete(messageUuid);
      busyRef.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function mutate(form: FormData, remove: boolean) {
    const id = String(form.get('message_id'));
    const original = index.get(id);
    if (changing.current || !original || original.sender_id !== currentUserId) return;
    changing.current = true;
    echoes.add(id);
    setMutation(id);
    setMutationError('');
    form.set('viewer', currentUserId);
    try {
      const ok = await (remove ? revoke : saveEdit)(form);
      if (!alive.current) return;
      if (!ok) {
        setMutationError('Chưa thể cập nhật. Hãy kiểm tra quyền và thời hạn 15 phút.');
        accept(conversationId);
        return;
      }
      setMore('');
      // Both actions return a boolean. Read the authoritative edit or
      // tombstone rather than inventing a client-side modification time.
      accept(conversationId);
    } catch {
      if (alive.current) {
        setMutationError('Mất kết nối. Đang đối chiếu tin nhắn.');
        accept(conversationId);
      }
    } finally {
      echoes.delete(id);
      changing.current = false;
      if (alive.current) setMutation('');
    }
  }
  const editMessage = (form: FormData) => mutate(form, false);
  const deleteMessage = (form: FormData) => mutate(form, true);
  const charCount = [...draft].length;

  useEffect(() => {
    if (!draftReady || !uncertain || !pendingMessageId || offline || busy) return;
    let stale = false;
    // Returning to the room or coming back online may reveal a late receipt.
    // This path may read a committed row, never initiate a send.
    const verify = async () => {
      if (!formRef.current || busyRef.current) return;
      const form = new FormData(formRef.current);
      form.set('viewer', currentUserId);
      try {
        const result = await sendMessage(form, true);
        if (
          stale ||
          !result.ok ||
          busyRef.current ||
          latestDraftRef.current.pendingMessageId !== pendingMessageId
        )
          return;
        accept(conversationId, result.row);
        awaiting.current = false;
        setUncertain(false);
        setError('');
        Object.assign(latestDraftRef.current, { draft: '', pendingMessageId: '', reply: '' });
        setDraft('');
        setPendingMessageId('');
        setReply('');
        flushDraftSave();
      } catch {
        /* Keep both the text and retry token. */
      }
    };
    const timer = setTimeout(verify, 800);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [
    draftReady,
    uncertain,
    pendingMessageId,
    offline,
    busy,
    currentUserId,
    conversationId,
    accept,
    flushDraftSave,
  ]);
  const day = (stamp: string) => dayFormat.format(new Date(stamp));
  return (
    <div
      className="chat-shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (emoji) {
            setEmoji(false);
            emojiButton.current?.focus();
          }
          if (more) {
            document.querySelector<HTMLButtonElement>('#msg-' + more + ' .more-trigger')?.focus();
            setMore('');
          }
        }
      }}
    >
      <section className="chat-main" aria-label="Tin nhắn">
        <header className="tea-head">
          <button type="button" aria-label="Danh sách hội thoại" className="tea-back" onClick={showList}>
            ‹
          </button>
          <RoomFace room={room} />
          <div className="tea-title">
            <h2>{room.title}{locked && <span className="tea-locked">Đã khóa</span>}</h2>
            <small>
              {kind === 'direct'
                ? 'Trò chuyện riêng'
                : (kind === 'system' ? 'Phòng chung' : 'Nhóm') + ' · ' + room.member_count + ' thành viên'}
            </small>
          </div>
          <button
            ref={historyTriggerRef}
            type="button"
            aria-label="Tìm tin nhắn"
            title="Tìm tin nhắn"
            onClick={(e) => openHistory({ id: null, include: false }, e.currentTarget)}
          >
            <svg
              width="21"
              height="21"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Thành viên và cài đặt"
            title="Thành viên và cài đặt"
            onClick={() => {
              setDrawer(true);
              options.current?.showModal();
            }}
          >
            •••
          </button>
        </header>
        {history && (
          <ChatHistory
            key={room.lifecycle_version ?? conversationId}
            viewer={currentUserId}
            onJump={jump}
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
          onScroll={rowScroll}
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
          {initialMessages.map((m, i) => {
            const mine = m.sender_id === currentUserId;
            const quoted = m.reply_to ? index.get(m.reply_to) : undefined;
            const withinEditWindow =
              nowMs === null ? true : nowMs - new Date(m.created_at).getTime() < EDIT_WINDOW_MS;
            const senderInitial = [...(m.sender_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨';

            const prev = initialMessages[i - 1];
            const newDay = !prev || day(m.created_at) !== day(prev.created_at);
            const grouped =
              !newDay &&
              m.id !== unread &&
              prev.sender_id === m.sender_id &&
              Date.parse(m.created_at) - Date.parse(prev.created_at) < 300000;
            return (
              <div className="tea-entry" key={m.id}>
                {newDay && (
                  <div className="tea-day">
                    <span>{day(m.created_at)}</span>
                  </div>
                )}
                {m.id === unread && <div className="tea-unread">Tin chưa đọc</div>}
                <div className={'chat-row' + (mine ? ' own' : '') + (grouped ? ' grouped' : '')}>
                  <Link
                    className="face-link"
                    aria-label={'Hồ sơ ' + m.sender_name}
                    href={'/members/' + m.sender_id}
                  >
                    <AvatarImage
                      src={faces.get(m.sender_id)}
                      alt=""
                      fallbackText={senderInitial}
                      className="chat-face"
                      width={38}
                      height={38}
                    />
                  </Link>
                  <article
                    className={'chat-message' + (mine ? ' mine' : '')}
                    tabIndex={-1}
                    id={'msg-' + m.id}
                  >
                    <div className="bubble-head">
                      {!grouped && !mine && <strong>{m.sender_name}</strong>}
                      {!mine && !grouped && !locked && lockedIds.has(m.sender_id) && <span className="tea-locked">Đã khóa</span>}
                      {mine && last?.id === m.id && !m.deleted_at && seen(m, peer) && <span>Đã xem</span>}
                      <time dateTime={m.created_at} suppressHydrationWarning>
                        {clockFormat.format(new Date(m.created_at))}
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
                                ? jump(quoted.id)
                                : openHistory({ id: m.reply_to, include: true }, e.currentTarget)
                            }
                          >
                            {quoted && !quoted.deleted_at && <b>{quoted.sender_name} · </b>}
                            {quoted ? excerpt(quoted) : 'Mở tin nhắn gốc ↗'}
                          </button>
                        )}
                        <p>{m.body}</p>
                        {m.edited_at && <small>Đã chỉnh sửa</small>}

                        <button
                          className="more-trigger"
                          type="button"
                          aria-expanded={more === m.id}
                          aria-label="Tác vụ tin nhắn"
                          onClick={() => {
                            setMore(more === m.id ? '' : m.id);
                            setMutationError('');
                          }}
                        >
                          •••
                        </button>
                        {more === m.id && (
                          <div className="message-tools" aria-busy={!!mutation}>
                            {mutationError && <p role="alert">{mutationError}</p>}
                            <button
                              type="button"
                              disabled={busy || locked}
                              onClick={() => {
                                changeDraft(draft, m.id);
                                setMore('');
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
                                        bodyField.setCustomValidity('Nội dung tin nhắn không được để trống.');
                                        bodyField.reportValidity();
                                        bodyField.focus();
                                      } else {
                                        e.preventDefault();
                                        void editMessage(new FormData(e.currentTarget));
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
                                    <button disabled={!!mutation || offline}>
                                      {mutation ? 'Đang lưu…' : 'Lưu'}
                                    </button>
                                  </form>
                                </details>
                                <details className="dx-inline-confirm">
                                  <summary>Thu hồi</summary>
                                  <form action={deleteMessage}>
                                    <input type="hidden" name="conversation_id" value={conversationId} />
                                    <input type="hidden" name="message_id" value={m.id} />
                                    <button disabled={!!mutation || offline}>
                                      {mutation ? 'Đang thu hồi…' : 'Xác nhận thu hồi'}
                                    </button>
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
                        )}
                      </>
                    )}
                  </article>
                </div>
              </div>
            );
          })}
          {!busy && !uncertain && !initialMessages.length && (
            <div className="empty-chat">
              <span>梨</span>
              <p>Gửi lời chào để bắt đầu cuộc trò chuyện.</p>
            </div>
          )}
          {(busy || uncertain) && draft.trim() && (
            <div className="chat-row own optimistic" role="status">
              <article className="chat-message mine">
                <p>{draft}</p>
                <small>{busy ? 'Đang gửi…' : 'Chưa xác nhận'}</small>
              </article>
            </div>
          )}
          <div ref={end} className="read-marker" aria-hidden="true" />
        </div>
        {anchor && (
          <button type="button" className="chat-jump" onClick={bottom} aria-live="polite">
            {incoming ? incoming + ' tin mới' : 'Về cuối'} ↓
          </button>
        )}
        <div className="tea-bottom">
          {locked && <p className="tea-lock-notice" role="status">Tài khoản đã bị khóa. Bạn chỉ có thể xem tin cũ.</p>}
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
              <button type="button" disabled={busy} onClick={() => changeDraft(draft, '')}>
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
          {emoji && (
            <div className="tea-emoji" role="group" aria-label="Biểu cảm">
              {[
                '😊',
                '😄',
                '😂',
                '🥹',
                '🥰',
                '😮',
                '🤔',
                '😢',
                '👏',
                '👍',
                '❤️',
                '🌸',
                '🍵',
                '🌙',
                '✨',
                '🎉',
              ].map((icon) => (
                <button
                  key={icon}
                  type="button"
                  disabled={draft.length + icon.length > 4000}
                  onClick={() => {
                    const field = editor.current;
                    if (!field) return;
                    const pos = field.selectionStart;
                    changeDraft(draft.slice(0, pos) + icon + draft.slice(field.selectionEnd));
                    setEmoji(false);
                    requestAnimationFrame(() => {
                      field.focus();
                      field.setSelectionRange(pos + icon.length, pos + icon.length);
                    });
                  }}
                >
                  {icon}
                </button>
              ))}
            </div>
          )}
          <form
            ref={formRef}
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
            className="chat-composer"
          >
            <input type="hidden" name="conversation_id" value={conversationId} />
            <input type="hidden" name="reply_to" value={reply || ''} />
            <input type="hidden" name="client_message_id" value={pendingMessageId} />
            <button
              type="button"
              ref={emojiButton}
              className="tea-smile"
              aria-label="Chọn biểu cảm"
              aria-expanded={emoji}
              disabled={locked || busy || !draftReady}
              onClick={() => setEmoji((v) => !v)}
            >
              <svg
                width="23"
                height="23"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9.4" />
                <path d="M8 14q4 5 8 0M9 9v2m6-2v2" />
              </svg>
            </button>
            <textarea
              name="body"
              ref={editor}
              value={draftReady && !busy ? draft : ''}
              readOnly={locked || busy || !draftReady}
              onChange={(e) => changeDraft(e.target.value)}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.repeat && !e.shiftKey) {
                  e.preventDefault();
                  return;
                }
                if (
                  sendKey(
                    e.key,
                    e.shiftKey,
                    e.nativeEvent.isComposing || composing.current,
                    e.repeat,
                    e.keyCode,
                  ) &&
                  (e.ctrlKey || e.metaKey || !window.matchMedia('(pointer: coarse)').matches)
                ) {
                  e.preventDefault();
                  if (!locked && !busy && draftReady && !offline && draft.trim()) e.currentTarget.form?.requestSubmit();
                }
              }}
              required
              maxLength={4000}
              rows={1}
              placeholder={locked ? 'Không thể gửi tin' : !draftReady ? 'Đang khôi phục bản nháp…' : busy ? 'Đang gửi…' : 'Viết tin nhắn…'}
              aria-label="Nội dung tin nhắn"
              aria-describedby="tea-help"
            />
            <button
              type="submit"
              aria-label="Gửi"
              disabled={locked || busy || !draftReady || offline || !draft.trim()}
              title={locked ? 'Tài khoản đã bị khóa' : offline ? 'Chờ kết nối mạng' : !draft.trim() ? 'Nhập nội dung để gửi' : 'Gửi tin nhắn'}
            >
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 3 3 10l8 3 3 8zM11 13 21 3" />
              </svg>
            </button>
          </form>
          <div id="tea-help">
            <span>
              {draft.trim() && !busy && !draftStorageError ? 'Bản nháp · ' : ''}
              {charCount}/4000
            </span>
            <span className="tea-shortcut">Enter hoặc Ctrl/⌘ + Enter để gửi · Shift + Enter xuống dòng</span>
            <span className="tea-mobile">
              {offline ? 'Ngoại tuyến' : draft.trim() ? 'Chạm mũi tên để gửi' : 'Nhập nội dung để gửi'}
            </span>
          </div>
        </div>
      </section>
      <dialog
        className="tea-options"
        ref={options}
        aria-label="Thành viên và cài đặt"
        onClose={() => setDrawer(false)}
      >
        <div className="tea-brand">
          <strong>{room.title}</strong>
          <button type="button" aria-label="Đóng cài đặt" onClick={() => options.current?.close()}>
            ×
          </button>
        </div>
        <label>
          Nền cuộc trò chuyện
          <select aria-label="Nền cuộc trò chuyện" value={paper} onChange={(e) => choose(e.target.value)}>
            {Object.entries(papers).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <details className="tea-guide">
          <summary>Hướng dẫn trò chuyện</summary>
          <p>
            Chọn dấu ••• cạnh tin để trả lời, báo cáo hoặc sửa và thu hồi tin của bạn trong 15 phút. Dùng kính
            lúp để tìm tin cũ.
          </p>
          <p>
            Tìm bạn trên trang Cộng đồng. Mở hồ sơ để kết bạn, chặn hoặc báo cáo. Khi ngoại tuyến, bạn có thể
            tiếp tục viết nháp. Thử lại sẽ kiểm tra mã gửi trước.
          </p>
          <Link href="/community#tim-ban">Tìm bạn</Link> · <Link href="/community#tao-nhom">Tạo nhóm</Link>
        </details>
        <aside className="chat-members">
          <details className="dx-member-drawer">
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
                    {lockedIds.has(m.user_id) ? <span>{m.display_name}<span className="tea-locked">Đã khóa</span></span> :
                    <Link href={`/members/${m.user_id}`}>{m.display_name}</Link>}
                  </strong>
                  <small>
                    {m.role === 'owner' ? 'Chủ nhóm' : m.role === 'admin' ? 'Quản trị viên' : 'Thành viên'}
                    {!lockedIds.has(m.user_id) && <> · {m.last_seen_at && nowMs !== null && nowMs - new Date(m.last_seen_at).getTime() < 120000
                      ? 'Đang hoạt động'
                      : 'Ngoại tuyến'}</>}
                  </small>
                </span>
                {canManage && myRole === 'owner' && m.user_id !== currentUserId && m.role !== 'owner' && (
                  <form key={m.role} action={setGroupMemberRole} className="member-role-form">
                    <input type="hidden" name="conversation_id" value={conversationId} />
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <select name="role" defaultValue={m.role} aria-label={`Vai trò của ${m.display_name}`}>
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
                        <input type="checkbox" required name="confirmed" value={m.user_id} /> Trao quyền cho{' '}
                        {m.display_name}. Tôi sẽ trở thành quản trị viên và cần chủ mới bàn giao lại nếu muốn
                        lấy lại quyền.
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
        <ChatOptions
          conversation={room}
          enabled={enabled}
          members={members}
          canManageGroup={canManage}
          search={search}
        />
      </dialog>
    </div>
  );
}
