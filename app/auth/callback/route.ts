import {NextRequest,NextResponse} from 'next/server';
import {authClient} from '../../../lib/auth';
import {recoveryDestination} from '../../../lib/account-security';
import {parseAppOrigin} from '../../../lib/app-origin';
export async function GET(request:NextRequest) {
  const origin=parseAppOrigin(process.env.APP_ORIGIN);
  if(!origin) return new Response('Dịch vụ tài khoản chưa sẵn sàng.',{status:503});
  const codes=request.nextUrl.searchParams.getAll('code');
  let route='/login?status=callback';
  if(codes.length===1 && codes[0] && codes[0].length<=2048) {
    try {
      const client=await authClient(true);
      const {data,error}=await client.auth.exchangeCodeForSession(codes[0]);
      if(!error && data.session) route=recoveryDestination(request.nextUrl.searchParams.get('next'));
    } catch { route='/login?status=unavailable'; }
  }
  const response=NextResponse.redirect(new URL(route,origin));
  response.headers.set('Cache-Control','private, no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  return response;
}
