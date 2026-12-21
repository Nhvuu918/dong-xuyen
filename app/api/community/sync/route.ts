import { authClient } from '../../../../lib/auth';
import { authFetch } from '../../../../lib/session-access';
import { isCommunityUuid } from '../../../../lib/community-security';
import { chatData } from '../../../../lib/chat-data';

export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
      Vary: 'Cookie',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const room = params.get('room'),
    viewer = params.get('viewer');
  const ids = [...new Set(params.getAll('id'))];
  if (
    !isCommunityUuid(viewer) ||
    (room !== null && !isCommunityUuid(room)) ||
    ids.length > 16 ||
    ids.some((id) => !isCommunityUuid(id)) ||
    (!room && ids.length)
  )
    return reply(null, 400);
  try {
    const client = await authClient(false, authFetch(AbortSignal.timeout(9000)));
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error && (error.status === 0 || (error.status ?? 0) >= 500)) return reply(null, 503);
    if (error || !user?.email_confirmed_at || user.id !== viewer) return reply(null, 401);
    const active = await client.rpc('dx_session_active');
    if (active.error && !['42501', 'PGRST301'].includes(active.error.code)) return reply(null, 503);
    if (active.error || active.data !== true) return reply(null, 401);
    const data = await chatData(client, viewer, room, ids);
    return data ? reply(data) : reply(null, 503);
  } catch {
    return reply(null, 503);
  }
}
