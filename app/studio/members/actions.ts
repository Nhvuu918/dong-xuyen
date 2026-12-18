'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';

export async function moderate(form: FormData) {
  const member = form.get('member');
  const revision = String(form.get('revision') ?? '');
  const action = String(form.get('decision'));
  const reason = String(form.get('reason') ?? '').trim();
  const report = form.get('report') || null;
  if (!isCommunityUuid(member) || !/^\d{1,9}$/.test(revision)
    || !['lock','unlock','revoke'].includes(action) || reason.length < 3 || reason.length > 300
    || (report && (!isCommunityUuid(report) || action !== 'lock')) || form.get('confirm') !== 'yes')
    redirect('/studio/members?status=invalid');
  const client = await authClient(true);
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const admin = await client.rpc('dx_is_admin');
  if (admin.error || admin.data !== true) redirect('/account');
  const {data,error} = await client.rpc('dx_admin_moderate', {
    p_member:member, p_revision:Number(revision), p_action:action, p_reason:reason, p_report:report
  });
  const status = error?.code === '40001' ? 'stale' : error || data !== Number(revision)+1 ? 'failed' : 'saved';
  for (const path of ['/studio/community','/studio/audit','/studio/members']) revalidatePath(path);
  redirect('/studio/members?q='+member+'&status='+status);
}
