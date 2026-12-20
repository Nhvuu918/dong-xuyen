'use server';
import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

async function requireAdmin() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const admin = await client.rpc('dx_is_admin');
  if (admin.error || admin.data !== true) redirect('/account');
  return client;
}

export async function broadcastAnnouncement(form: FormData) {
  const title = String(form.get('title') ?? '').trim();
  const message = String(form.get('message') ?? '').trim();
  const campaignKey = String(form.get('campaign_key') ?? '').trim();
  if (title.length < 2 || title.length > 120 || message.length < 2 || message.length > 1200
    || !/^[A-Za-z0-9._:-]{8,100}$/.test(campaignKey)) {
    redirect('/studio/notifications?status=invalid');
  }
  const client = await requireAdmin();
  const { data, error } = await client.rpc('dx_admin_broadcast_notification', {
    p_title: title, p_message: message, p_dedupe_key: campaignKey,
  });
  if (error) redirect('/studio/notifications?status=failed');
  revalidatePath('/studio/notifications');
  redirect(`/studio/notifications?status=sent&count=${encodeURIComponent(String((data as { accepted_recipients?: number } | null)?.accepted_recipients ?? 0))}`);
}
