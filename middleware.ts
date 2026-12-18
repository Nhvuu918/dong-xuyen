import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { readSupabasePublicConfig } from './lib/runtime-config';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const config = readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production');

  if (!config && /^\/(account|community|studio|members|store\/(orders|wallet|seller)|auth\/update-password)(?:\/|$)/.test(request.nextUrl.pathname)) {
    return new NextResponse('Dịch vụ tài khoản tạm thời chưa sẵn sàng. Vui lòng thử lại sau.', {
      status: 503, headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (config) {
    const client = createServerClient(config.url, config.anonKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values) {
          for (const { name, value } of values) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of values) response.cookies.set(name, value, options);
        },
      },
    });
    try {
      await client.auth.getUser();
    } catch {
      // Protected pages and actions independently fail closed if auth cannot be verified.
    }
  }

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
    '/games/:path*',
    '/store/:path*',
    '/map/:path*',
    '/api/profile/:path*',
    '/api/studio/:path*',
  ],
};
