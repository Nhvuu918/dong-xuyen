import { parseAppOrigin } from '../../../../lib/app-origin';
import { authClient } from '../../../../lib/auth';
import { globalSignOut } from '../../../../lib/global-sign-out';
import { authFetch, sessionAccess } from '../../../../lib/session-access';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Origin' };
function unavailable() {
  return Response.json({ error: 'unavailable' }, { status: 503, headers });
}

// The signed-in caller is the only possible subject. No account or session IDs are accepted.
export async function POST(request: Request) {
  const origin = parseAppOrigin(process.env.APP_ORIGIN)?.origin;
  if (!origin) return unavailable();
  if (request.headers.get('origin') !== origin) {
    return Response.json({ error: 'origin_not_allowed' }, { status: 403, headers });
  }
  try {
    const deadline = AbortSignal.timeout(8000);
    const logout = globalSignOut(authFetch(deadline));
    const client = await authClient(true, logout.fetch);
    const access = await sessionAccess(client, () => false, deadline);
    if (access === 'unavailable') return unavailable();
    if (access !== 'active') return Response.json({ error: 'unauthorized' }, { status: 401, headers });
    if (!await logout.run(client) || deadline.aborted) return unavailable();
    return new Response(null, { status: 204, headers });
  } catch {
    return unavailable();
  }
}
