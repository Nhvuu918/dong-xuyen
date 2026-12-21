import 'server-only';
import { cache } from 'react';
import { authClient } from './auth';
import { authFetch, sessionAccess } from './session-access';
import { readSupabasePublicConfig } from './runtime-config';
import type { Audience } from './world';

// Share the shell and atlas checks within one server render. Never cache across sessions.
export const navigationAudience = cache(async (): Promise<Audience> => {
  if (!readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production')) return 'guest';
  try {
    const deadline = AbortSignal.timeout(6000);
    const client = await authClient(false,authFetch(deadline));
    const access = await sessionAccess(client,() => false,deadline);
    if (access === 'unavailable') return 'unknown';
    if (access !== 'active') return 'guest';
    const admin = await client.rpc('dx_is_admin');
    return !admin.error && admin.data === true ? 'admin' : 'member';
  } catch { return 'unknown'; }
});
