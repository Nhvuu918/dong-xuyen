import type { SupabaseClient } from '@supabase/supabase-js';

// Supabase JS intentionally ignores 401/403/404 during sign-out and can clear the
// local cookie even when other sessions survive. Require a provider acknowledgement.
// Create one observer per request. Do not retain response bodies or request headers.
export function globalSignOut(transport: typeof fetch = fetch) {
  let acknowledged = false;
  const observed: typeof fetch = async (input, init) => {
    const response = await transport(input, init);
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (method === 'POST' && url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'global') {
      acknowledged = response.ok && !response.redirected;
    }
    return response;
  };
  return {
    fetch: observed,
    async run(client: SupabaseClient): Promise<boolean> {
      acknowledged = false;
      try {
        const { error } = await client.auth.signOut({ scope: 'global' });
        return !error && acknowledged;
      } catch {
        return false;
      }
    },
  };
}
