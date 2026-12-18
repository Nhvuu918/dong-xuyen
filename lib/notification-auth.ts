import type { SupabaseClient } from '@supabase/supabase-js';

export function isNotificationPath(pathname: string) {
  return /^\/notifications(?:\/|$)/.test(pathname);
}

const invalidSessions = new Set([
  'bad_jwt', 'session_expired', 'session_not_found', 'user_banned', 'user_not_found',
  'refresh_token_not_found', 'refresh_token_already_used',
]);

type Access = 'active' | 'unavailable' | '/login' | '/login?status=session' | '/login?status=check';

// Use one deadline for refresh, getUser and the session RPC, including SDK retries.
export function notificationFetch(deadline: AbortSignal): typeof fetch {
  return (input, init) => {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, { ...init, signal: signal ? AbortSignal.any([deadline, signal]) : deadline });
  };
}

export async function notificationAccess(
  client: SupabaseClient, sessionCleared: () => boolean, deadline: AbortSignal,
): Promise<Access> {
  if (deadline.aborted) return 'unavailable';
  let expire: () => void;
  const timedOut = new Promise<Access>(resolve => {
    expire = () => resolve('unavailable');
    deadline.addEventListener('abort', expire, { once: true });
  });
  try {
    return await Promise.race([validate(client, sessionCleared, deadline), timedOut]);
  } finally {
    deadline.removeEventListener('abort', expire!);
  }
}

async function validate(client: SupabaseClient, sessionCleared: () => boolean, deadline: AbortSignal): Promise<Access> {
  try {
    const { data: { user }, error } = await client.auth.getUser();
    if (deadline.aborted) return 'unavailable';
    if (error) {
      // Supabase maps both a missing cookie and a revoked session to this error.
      // Cookie removal only changes the login message, never the access decision.
      if (error.name === 'AuthSessionMissingError') return sessionCleared() ? '/login?status=session' : '/login';
      if (error.code === 'email_not_confirmed') return '/login?status=check';
      if (error.code && invalidSessions.has(error.code)) return '/login?status=session';
      return 'unavailable';
    }
    if (!user) return '/login';
    if (!user.email_confirmed_at) return '/login?status=check';

    const session = await client.rpc('dx_session_active');
    if (session.error || typeof session.data !== 'boolean') return 'unavailable';
    return session.data ? 'active' : '/login?status=session';
  } catch {
    return 'unavailable';
  }
}

export function loginRedirectStatus(method: string) {
  return method === 'GET' || method === 'HEAD' ? 307 : 303;
}
