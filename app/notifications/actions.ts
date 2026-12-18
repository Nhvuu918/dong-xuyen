'use server';

import { authClient } from '../../lib/auth';
import { isCommunityUuid } from '../../lib/community-security';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

async function activeClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  return client;
}

export async function markNotificationRead(form: FormData) {
  const id = String(form.get('notification_id') ?? '');
  if (!isCommunityUuid(id)) redirect('/notifications?status=invalid');
  const client = await activeClient();
  const { error } = await client.rpc('dx_mark_notification_read', { p_id: id });
  revalidatePath('/notifications');
  if (error) redirect('/notifications?status=read_failed');
}

export async function markAllNotificationsRead() {
  const client = await activeClient();
  const { error } = await client.rpc('dx_mark_all_notifications_read');
  revalidatePath('/notifications');
  if (error) redirect('/notifications?status=read_failed');
}

export async function saveNotificationPreferences(form: FormData) {
  const keys = [
    'friend_activity','direct_messages','group_messages','group_invites',
    'coin_transfers','store_updates','game_results','achievements','wall_activity','system_announcements',
  ] as const;
  const preferences = Object.fromEntries(keys.map((key) => [key, form.get(key) === 'on']));
  const client = await activeClient();
  const { error } = await client.rpc('dx_notification_preferences_set', { p_preferences: preferences });
  revalidatePath('/notifications');
  revalidatePath('/notifications/settings');
  if (error) redirect('/notifications/settings?status=save_failed');
  redirect('/notifications/settings?status=saved');
}
