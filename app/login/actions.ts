'use server';
import {authClient} from '../../lib/auth';
import {redirect} from 'next/navigation';
import {parseAppOrigin} from '../../lib/app-origin';
import {isRegistrationEmail,isValidNewPassword} from '../../lib/account-security';
import {readSupabasePublicConfig} from '../../lib/runtime-config';

export async function authenticate(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const password = form.get('password');
  const mode = form.get('mode');
  if (mode === 'signup' && !isRegistrationEmail(email)) redirect('/login?status=gmail');
  if ((mode !== 'login' && mode !== 'signup') || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)
    || typeof password !== 'string' || password.length < 8 || password.length > 128
    || (mode === 'signup' && !isValidNewPassword(password))) redirect('/login?status=invalid');
  if (!readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production')) redirect('/login?status=unavailable');
  const origin = parseAppOrigin(process.env.APP_ORIGIN);
  if (mode === 'signup' && !origin) redirect('/login?status=unavailable');
  let destination = '/login?status=unavailable';
  try {
    const client = await authClient(true);
    if (mode === 'signup' && origin) {
      const {error} = await client.auth.signUp({email,password,options:{emailRedirectTo:new URL('/auth/callback',origin).href}});
      if (!error || (error.status && error.status >= 400 && error.status < 500)) destination = '/login?status=check';
    } else {
      const {error,data} = await client.auth.signInWithPassword({email,password});
      if (!error && data.session && data.user?.email_confirmed_at) {
        const active = await client.rpc('dx_session_active');
        if (!active.error && active.data === true) destination = '/account';
        else {
          await client.auth.signOut({scope:'local'});
          destination = '/login?status=failed';
        }
      }
      else if (!error || (error.status && error.status >= 400 && error.status < 500)) destination = '/login?status=failed';
    }
  } catch { /* Keep provider diagnostics out of public responses. */ }
  redirect(destination);
}

export async function logout() {
  const client=await authClient(true);
  const {error}=await client.auth.signOut({scope:'local'});
  redirect(error ? '/account?status=logout_failed' : '/');
}
