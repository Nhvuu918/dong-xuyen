'use server';
import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

export async function archiveMedia(form: FormData) {
  const id = form.get('id');
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) redirect('/studio/media?status=invalid');
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, { data: admin }] = await Promise.all([
    client.rpc('dx_session_active'),
    client.rpc('dx_is_admin'),
  ]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin !== true) redirect('/account');
  const result = await client.rpc('dx_archive_media_asset', { p_id: id });
  revalidatePath('/studio');
  revalidatePath('/studio/media');
  redirect(result.error ? '/studio/media?status=archive_failed' : result.data === true ? '/studio/media?status=archived' : '/studio/media?status=not_found');
}
