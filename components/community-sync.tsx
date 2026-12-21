'use client';
import { useEffect, useRef, useState } from 'react';
import { syncLabel, createChatLink } from '../lib/chat-sync';
import { SESSION_ENDED_EVENT } from '../lib/client-privacy';
import { isCommunityUuid } from '../lib/community-security';
import { eventKey } from '../lib/chat-state';
import { communityBrowserClient } from '../lib/supabase-browser';

export type Hint = { room: string; id: string; version: string };
export default function CommunitySync({
  userId,
  label,
  rooms,
  onSync,
  onEnd,
  echoes,
  onNotifications,
}: {
  onNotifications?: () => void;
  userId: string;
  label?: string;
  rooms?: string[];
  onSync?: (changes?: Hint[]) => void;
  onEnd?: () => void;
  echoes?: Set<string>;
}) {
  const [status, setStatus] = useState('Đang kết nối');
  const [online, setOnline] = useState(true);
  const callbacks = useRef({ onSync, onEnd, onNotifications });
  callbacks.current = { onSync, onEnd, onNotifications };
  // Keep the same channel when only the order, preview or active room changes.
  const scope = rooms?.filter(isCommunityUuid).sort().join(',') ?? '';
  const inChat = !!onSync;
  useEffect(() => {
    const client = communityBrowserClient();
    let stopped = false,
      live = false,
      pending: number | undefined;
    const allowed = new Set(scope.split(',').filter(Boolean));
    const recent = new Set<string>();
    const changes = new Map<string, Hint>();
    let reconcile = false;
    const update = () => {
      setOnline(navigator.onLine);
      setStatus(syncLabel(navigator.onLine, live));
    };
    const queue = (hint?: Hint | null) => {
      if (stopped || document.hidden || !navigator.onLine) return;
      if (hint === undefined) reconcile = true;
      if (hint) changes.set(hint.id, hint);
      if (pending !== undefined) return;
      pending = window.setTimeout(
        () => {
          pending = undefined;
          if (stopped || document.hidden || !navigator.onLine) return;
          const batch = reconcile ? undefined : [...changes.values()];
          reconcile = false;
          changes.clear();
          if (inChat) callbacks.current.onSync?.(batch);
          else callbacks.current.onNotifications?.();
        },
        inChat ? 55 : 350,
      );
    };
    const refresh = () => queue();
    const link = createChatLink(
      (signal) => {
        const channel = client.channel('dx-sync-' + userId + '-' + crypto.randomUUID());
        let active = true;
        const release = () => {
          active = false;
          void client.removeChannel(channel).catch(() => {});
        };
        const attach = () => {
          if (!active || stopped) return;
          try {
            if (allowed.size) {
              channel.on(
                'postgres_changes',
                {
                  event: '*',
                  schema: 'public',
                  table: 'dx_messages',
                  filter: 'conversation_id=in.(' + scope + ')',
                },
                (payload) => {
                  if (!active || stopped || document.hidden || !navigator.onLine) return;
                  const row = payload.new as Record<string, unknown>;
                  if (
                    !isCommunityUuid(row.conversation_id) ||
                    !allowed.has(row.conversation_id) ||
                    !isCommunityUuid(row.id)
                  )
                    return;
                  // An in-flight write will reconcile after its server receipt. A socket
                  // echo is never sufficient to acknowledge or remove the local draft.
                  if (
                    row.sender_id === userId &&
                    (echoes?.has(row.id) || echoes?.has(String(row.client_message_id)))
                  )
                    return;
                  const hint = {
                    room: row.conversation_id,
                    id: row.id,
                    version: String(row.deleted_at || row.edited_at || row.created_at),
                  };
                  const key = eventKey(hint);
                  if (recent.has(key)) return;
                  recent.add(key);
                  if (recent.size > 192) recent.delete(recent.values().next().value!);
                  // Payloads invalidate individual rows only. Never render a socket body.
                  queue(hint);
                },
              );
            }
            channel.on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'dx_notifications', filter: 'user_id=eq.' + userId },
              (payload) => {
                if (!active || stopped) return;
                const n = payload.new as Record<string, unknown>;
                if (inChat && n.kind === 'message' && allowed.has(String(n.entity_id))) return;
                queue(inChat ? null : undefined);
              },
            );
            // No status is trusted from the socket. Reload only authorized rows.
            channel.on('postgres_changes', {
              event: '*', schema: 'public', table: 'dx_inbox_versions', filter: 'user_id=eq.' + userId,
            }, () => { if (active && !stopped) queue(); });
            channel.subscribe((state) => {
              if (active && !stopped) signal(state === 'SUBSCRIBED');
            });
          } catch {
            release();
            signal(false);
          }
        };
        // Attach the browser JWT before subscribing so RLS does not silently drop
        // postgres_changes rows for a channel that joined as anon.
        void client.realtime.setAuth().then(attach, () => {
          if (active && !stopped) {
            release();
            signal(false);
          }
        });
        return release;
      },
      (work, delay) => {
        const id = window.setTimeout(work, delay);
        return () => window.clearTimeout(id);
      },
      (connected) => {
        if (stopped) return;
        live = connected;
        update();
        if (connected) queue();
      },
    );
    const network = () => {
      if (stopped) return;
      live = false;
      if (navigator.onLine) {
        link.connect();
        if (inChat) queue();
      } else link.stop();
      update();
    };
    network();
    // Recalls may not emit an UPDATE under the non-deleted-row policy.
    let ticks = 0;
    const timer = window.setInterval(() => {
      if (++ticks % 3 === 0 || !live) queue();
    }, 15000);
    const handleSessionEnded = () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(pending);
      link.stop();
      void client.removeAllChannels().catch(() => {});
      setStatus('Phiên đã kết thúc');
      setOnline(false);
      callbacks.current.onEnd?.();
    };
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session?.user && session.user.id !== userId)) handleSessionEnded();
      else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        void client.realtime.setAuth(session.access_token).catch(() => {});
      }
    });
    window.addEventListener(SESSION_ENDED_EVENT, handleSessionEnded);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      subscription.unsubscribe();
      window.clearInterval(timer);
      window.clearTimeout(pending);
      window.removeEventListener(SESSION_ENDED_EVENT, handleSessionEnded);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      document.removeEventListener('visibilitychange', refresh);
      link.stop();
    };
  }, [scope, userId, inChat, echoes]);
  const title = label ?? 'Đồng bộ tin nhắn';
  return (
    <div className="chat-connection">
      <span role="status">{status}</span>
      <button
        type="button"
        className="sync-now"
        aria-label={title}
        title={title}
        disabled={!online}
        onClick={() => (inChat ? onSync?.() : onNotifications?.())}
      >
        ↻
      </button>
    </div>
  );
}
