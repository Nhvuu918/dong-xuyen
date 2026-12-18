'use server';
import { authClient } from '../../lib/auth';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { isOwnedMemberMediaPath } from '../../lib/runtime-config';
export async function saveProfile(form: FormData) {
  const nameValue = form.get('name');
  const quoteValue = form.get('quote');
  const bioValue = form.get('bio');
  const avatarValue = form.get('avatar_path');
  const coverValue = form.get('cover_path');

  if ([nameValue, quoteValue, bioValue, avatarValue, coverValue].some((value) => typeof value !== 'string')) {
    redirect('/account?status=invalid');
  }

  const name = (nameValue as string).normalize('NFC').trim();
  const quote = (quoteValue as string).normalize('NFC').trim();
  const bio = (bioValue as string).normalize('NFC').trim();
  const avatarPath = (avatarValue as string).trim();
  const coverPath = (coverValue as string).trim();

  if (!name || [...name].length > 60 || [...quote].length > 300 || [...bio].length > 500) {
    redirect('/account?status=invalid');
  }

  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');

  if ((avatarPath && !isOwnedMemberMediaPath(avatarPath, user.id)) || (coverPath && !isOwnedMemberMediaPath(coverPath, user.id))) {
    redirect('/account?status=invalid_media');
  }

  const result = await client.rpc('dx_update_profile', {
    p_name: name,
    p_quote: quote,
    p_bio: bio,
    p_avatar_path: avatarPath || null,
    p_cover_path: coverPath || null,
  });
  revalidatePath('/account');
  revalidatePath('/members/' + user.id);
  redirect(result.error ? '/account?status=save_failed' : '/account?status=saved');
}
