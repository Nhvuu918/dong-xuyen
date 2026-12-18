import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { readSupabasePublicConfig } from './runtime-config';
import { authFetch } from './session-access';

export async function authClient(writable = false, deadline?: AbortSignal) {
  const config = readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production');
  if (!config) throw new Error('Auth configuration missing or invalid');
  const jar = await cookies();
  return createServerClient(config.url, config.anonKey, {
    ...(deadline && { global: { fetch: authFetch(deadline) } }),
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        if (writable) {
          for (const { name, value, options } of values) jar.set(name, value, options);
        }
      },
    },
  });
}
