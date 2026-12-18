import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { readSupabasePublicConfig } from './lib/runtime-config';
import { isNotificationPath, loginRedirectStatus, notificationRedirect, sessionAccess, authFetch } from './lib/session-access';

function unavailable() {
  return new NextResponse('Dịch vụ tài khoản tạm thời chưa sẵn sàng. Vui lòng thử lại sau.', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function middleware(request: NextRequest) {
  const config = readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production');
  const path = request.nextUrl.pathname;
  const notifications = isNotificationPath(path);
  const updates: { name: string; value: string; options: CookieOptions }[] = [];
  let response: NextResponse | undefined;

  if (!config) {
    if (notifications || /^\/(account|community|studio|members|store\/(orders|wallet|seller)|auth\/update-password)(?:\/|$)/.test(path)) {
      response = unavailable();
    }
  } else {
    try {
      const deadline = notifications ? AbortSignal.timeout(8000) : undefined;
      const client = createServerClient(config.url, config.anonKey, {
        ...(deadline && { global: { fetch: authFetch(deadline) } }),
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            for (const { name, value } of values) request.cookies.set(name, value);
            updates.push(...values);
          },
        },
      });
      if (deadline) {
        const access = await sessionAccess(client, () => updates.some(({ options }) => options.maxAge === 0), deadline);
        if (access === 'unavailable') response = unavailable();
        else if (access !== 'active') response = NextResponse.redirect(new URL(notificationRedirect(access), request.url), loginRedirectStatus(request.method));
      } else {
        await client.auth.getUser();
      }
    } catch {
      // Other routes keep their existing page and action checks.
      if (notifications) response = unavailable();
    }
  }

  // Forward refreshed cookies to server components and keep all updates on terminal responses too.
  response ??= NextResponse.next({ request });
  for (const { name, value, options } of updates) response.cookies.set(name, value, options);
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Pragma', 'no-cache');
  response.headers.append('Vary', 'Cookie');
  response.headers.set('X-Request-Id', crypto.randomUUID());
  return response;
}

export const config = {
  runtime: 'nodejs',
  matcher: [
    '/account/:path*',
    '/login/:path*',
    '/forgot-password/:path*',
    '/auth/:path*',
    '/studio/:path*',
    '/community/:path*',
    '/members/:path*',
    '/notifications/:path*',
    '/games/:path*',
    '/store/:path*',
    '/map/:path*',
    '/api/profile/:path*',
    '/api/studio/:path*',
  ],
};
