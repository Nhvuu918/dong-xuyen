'use server';
import {authClient} from '../../lib/auth';
import {redirect} from 'next/navigation';
import {parseAppOrigin} from '../../lib/app-origin';

export async function requestPasswordReset(form:FormData){
 const email=form.get('email');
 if(typeof email!=='string'||email.trim().length>254||!/^\S+@\S+\.\S+$/.test(email.trim())) redirect('/forgot-password?status=invalid');
 const origin=parseAppOrigin(process.env.APP_ORIGIN);
 if(!origin) redirect('/forgot-password?status=unavailable');
 const redirectTo=new URL('/auth/callback?next=%2Fauth%2Fupdate-password',origin).toString();
 // Deliberately return the same public result for existing and unknown accounts.
 try { const client=await authClient(true); await client.auth.resetPasswordForEmail(email.trim(),{redirectTo}); } catch { /* Avoid account enumeration. */ }
 redirect('/forgot-password?status=sent');
}
