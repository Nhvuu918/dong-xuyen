import type { SupabaseClient } from '@supabase/supabase-js';

export function isNotificationPath(pathname: string) {
  return /^\/notifications(?:\/|$)/.test(pathname);
}

const invalidSessions = new Set([
  'bad_jwt', 'session_expired', 'session_not_found', 'user_banned', 'user_not_found',
  'refresh_token_not_found', 'refresh_token_already_used',
]);

type Access = 'active' | 'unavailable' | 'guest' | 'inactive' | 'unverified';

// Use one deadline for refresh, getUser and the session RPC, including SDK retries.
export function authFetch(deadline: AbortSignal): typeof fetch {
  return (input, init) => {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, { ...init, signal: signal ? AbortSignal.any([deadline, signal]) : deadline });
  };
}

export async function sessionAccess(
  client: SupabaseClient, sessionCleared: () => boolean, deadline: AbortSignal,
): Promise<Access> {
  if (deadline.aborted) return 'unavailable';
  const { promise, resolve } = Promise.withResolvers<Access>();
  const expire = () => resolve('unavailable');
  deadline.addEventListener('abort', expire, { once: true });
  try {
    return await Promise.race([validate(client, sessionCleared, deadline), promise]);
  } finally {
    deadline.removeEventListener('abort', expire);
  }
}

async function validate(client: SupabaseClient, sessionCleared: () => boolean, deadline: AbortSignal): Promise<Access> {
  try {
    const { data: { user }, error } = await client.auth.getUser();
    if (deadline.aborted) return 'unavailable';
    if (error) {
      // Supabase maps both a missing cookie and a revoked session to this error.
      // Cookie removal only changes the login message, never the access decision.
      if (error.name === 'AuthSessionMissingError') return sessionCleared() ? 'inactive' : 'guest';
      if (error.code === 'email_not_confirmed') return 'unverified';
      if (error.code && invalidSessions.has(error.code)) return 'inactive';
      return 'unavailable';
    }
    if (!user) return 'guest';
    if (!user.email_confirmed_at) return 'unverified';

    const session = await client.rpc('dx_session_active');
    if (session.error || typeof session.data !== 'boolean') return 'unavailable';
    return session.data ? 'active' : 'inactive';
  } catch {
    return 'unavailable';
  }
}

export function notificationRedirect(access: Exclude<Access, 'active' | 'unavailable'>) {
  if (access === 'unverified') return '/login?status=check';
  if (access === 'inactive') return '/login?status=session';
  return '/login';
}

export function loginRedirectStatus(method: string) {
  return method === 'GET' || method === 'HEAD' ? 307 : 303;
}
