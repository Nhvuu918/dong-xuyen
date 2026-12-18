'use server';
import {authClient} from '../../../lib/auth';
import {isValidNewPassword} from '../../../lib/account-security';
import {redirect} from 'next/navigation';

export async function updatePassword(form:FormData){
 const password=form.get('password'), confirmation=form.get('confirmation');
 if(!isValidNewPassword(password)||password!==confirmation) redirect('/auth/update-password?status=invalid');
 const client=await authClient(true);
 const {data:{user},error:userError}=await client.auth.getUser();
 if(userError||!user?.email_confirmed_at) redirect('/login?status=callback');
 const session=await client.rpc('dx_session_active');
 if(session.error||session.data!==true) redirect('/login?status=session');
 const {error}=await client.auth.updateUser({password});
 if(error) redirect('/auth/update-password?status=failed');
 const {error:signOutError}=await client.auth.signOut({scope:'global'});
 redirect(signOutError?'/login?status=password_updated_warning':'/login?status=password_updated');
}
