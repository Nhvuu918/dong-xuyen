'use server';
import {authClient} from '../../../lib/auth';
import {isValidNewPassword} from '../../../lib/account-security';
import {globalSignOut} from '../../../lib/global-sign-out';
import {redirect} from 'next/navigation';

export async function updatePassword(form:FormData){
 const password=form.get('password'), confirmation=form.get('confirmation');
 if(!isValidNewPassword(password)||password!==confirmation) redirect('/auth/update-password?status=invalid');
 const logout=globalSignOut();
 const client=await authClient(true,logout.fetch);
 const {data:{user},error:userError}=await client.auth.getUser();
 if(userError||!user?.email_confirmed_at) redirect('/login?status=callback');
 const session=await client.rpc('dx_session_active');
 if(session.error||session.data!==true) redirect('/login?status=session');
 const {error}=await client.auth.updateUser({password});
 if(error) redirect('/auth/update-password?status=failed');
 const confirmed=await logout.run(client);
 redirect(confirmed?'/login?status=password_updated':'/login?status=password_updated_warning');
}
