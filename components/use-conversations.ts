'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isCommunityUuid } from '../lib/community-security';
import { mergeMessages, type Update } from '../lib/chat-state';
import type { ChatMessage } from '../lib/chat-display';
import type { Hint } from './community-sync';

export function useConversations(initial: Update) {
  const { viewer } = initial;
  const fromServer = useRef(initial.rooms);
  const [rooms, setRooms] = useState(initial.rooms);
  const [panel, setPanel] = useState(initial.window);
  const [selected, setSelected] = useState(initial.window?.id ?? '');
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const current = useRef(selected);
  const controller = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const echoes = useRef(new Set<string>());
  const stopped = useRef(false);
  const queued = useRef(false);

  const cancel = useCallback(() => {
    revision.current++;
    controller.current?.abort();
    controller.current = null;
    queued.current = false;
  }, []);
  const end = useCallback(() => {
    stopped.current = true;
    cancel();
    setRooms([]);
    setPanel(undefined);
    setEnded(true);
  }, [cancel]);

  // One in-flight read per mounted viewer. Coalesce bursts into at most one
  // trailing reconciliation. Switching rooms or accepting a write supersedes it.
  const sync = useCallback(
    async function sync(hints?: Hint[]) {
      if (stopped.current) return;
      if (controller.current) {
        queued.current = true;
        return;
      }
      const room = current.current;
      const ids = hints?.filter((h) => h.room === room).map((h) => h.id);
      const full = hints === undefined || (ids && ids.length > 16);
      const query = new URLSearchParams({ viewer });
      if (room && (full || ids?.length)) query.set('room', room);
      if (!full) ids?.forEach((id) => query.append('id', id));
      const request = new AbortController();
      const ticket = ++revision.current;
      controller.current = request;
      const valid = () => !stopped.current && ticket === revision.current && room === current.current;
      const timeout = setTimeout(() => request.abort(), 11500);
      try {
        const response = await fetch('/api/community/sync?' + query, {
          cache: 'no-store',
          signal: request.signal,
          redirect: 'error',
        });
        if (!valid()) return;
        if (response.status === 401 || response.status === 403) {
          end();
          return;
        }
        if (!response.ok) throw Error();
        const data: Update = await response.json();
        if (!valid()) return;
        if (data.viewer !== viewer || (data.window && data.window.id !== room)) {
          end();
          return;
        }
        setRooms(data.rooms);
        if (data.denied || (room && !data.rooms.some((c) => c.conversation_id === room))) {
          setPanel(undefined);
          setError('Bạn không còn quyền xem cuộc trò chuyện này.');
          return;
        }
        setError('');
        if (data.window) {
          const incoming = data.window;
          setPanel((old) =>
            old?.id === room
              ? { ...incoming, messages: mergeMessages(old.messages, incoming.messages, true) }
              : incoming,
          );
        } else if (data.changes) {
          setPanel((previous) => {
            if (!previous || previous.id !== room) return previous;
            const updates = data.changes!.map((m) => ({
              ...m,
              sender_name:
                previous.members.find((p) => p.user_id === m.sender_id)?.display_name ??
                previous.messages.find((p) => p.sender_id === m.sender_id)?.sender_name ??
                'Thành viên',
            }));
            const messages = mergeMessages(previous.messages, updates);
            return messages === previous.messages ? previous : { ...previous, messages };
          });
        }
      } catch {
        if (valid()) setError('Chưa đồng bộ được. Nội dung đang xem có thể đã thay đổi.');
      } finally {
        clearTimeout(timeout);
        if (valid()) {
          controller.current = null;
          setLoading(false);
          if (queued.current) {
            queued.current = false;
            void sync();
          }
        }
      }
    },
    [viewer, end],
  );

  const open = useCallback(
    (id: string, push = true) => {
      if (stopped.current || !isCommunityUuid(id) || current.current === id) return;
      cancel();
      echoes.current.clear();
      current.current = id;
      setSelected(id);
      setLoading(true);
      setPanel(undefined);
      setError('');
      if (push) window.history.pushState(null, '', '/community/' + id);
      void sync();
    },
    [cancel, sync],
  );
  useEffect(() => {
    stopped.current = false;
    const back = () => {
      const match = location.pathname.match(/^\/community\/([^/]+)$/);
      if (match) open(match[1], false);
    };
    if (initial.window) window.addEventListener('popstate', back);
    return () => {
      stopped.current = true;
      window.removeEventListener('popstate', back);
      cancel();
    };
  }, [open, cancel, initial.window]);
  useEffect(() => {
    if (stopped.current || fromServer.current === initial.rooms) return;
    fromServer.current = initial.rooms;
    // A settings action can refresh the current route in place.
    if (initial.window?.id === current.current || !current.current) void sync();
  }, [initial.rooms, initial.window, sync]);
  const accept = useCallback(
    (room: string, message?: ChatMessage) => {
      if (stopped.current || current.current !== room) return;
      cancel();
      if (message)
        setPanel((old) =>
          old?.id === room ? { ...old, messages: mergeMessages(old.messages, [message]) } : old,
        );
      void sync();
    },
    [cancel, sync],
  );
  const read = useCallback((room: string, through: string) => {
    if (stopped.current || current.current !== room) return;
    // Only clear a count for a tail the server acknowledged. An overlapping
    // read or newer preview must be reconciled instead.
    if (controller.current) {
      queued.current = true;
      return;
    }
    setRooms((all) =>
      all.map((c) =>
        c.conversation_id === room &&
        c.unread_count &&
        c.last_message_at &&
        Date.parse(c.last_message_at) <= Date.parse(through)
          ? { ...c, unread_count: 0 }
          : c,
      ),
    );
  }, []);
  // Postgres Changes limits an IN filter to 100 values. Always cover the
  // current room. The remaining inbox also receives notification hints.
  const watched = rooms
    .map((c) => c.conversation_id)
    .sort()
    .slice(0, 99);
  if (selected && !watched.includes(selected) && rooms.some((c) => c.conversation_id === selected))
    watched.push(selected);
  return {
    viewer,
    rooms,
    panel,
    selected,
    loading,
    error,
    ended,
    open,
    accept,
    read,
    connection: { echoes: echoes.current, userId: viewer, rooms: watched, onSync: sync, onEnd: end },
  };
}
