'use server';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

async function adminClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  return client;
}

export async function reviewCommunityReport(form: FormData) {
  const id = String(form.get('report_id') ?? '');
  const status = String(form.get('status') ?? '');
  if (!isCommunityUuid(id) || !['reviewing', 'resolved', 'dismissed'].includes(status)) redirect('/studio/community?status=invalid');
  const client = await adminClient();
  const { data, error: result } = await client.rpc('dx_admin_review_community_report', { p_report_id: id, p_status: status });
  if (result || data !== true) redirect('/studio/community?status=failed');
  revalidatePath('/studio/community');
  redirect('/studio/community?status=saved');
}

export async function moderateWallReport(form: FormData) {
  const id = String(form.get('report_id') ?? '');
  const decision = String(form.get('decision') ?? '');
  if (!isCommunityUuid(id) || !['reviewing', 'dismissed', 'hide_content'].includes(decision)) redirect('/studio/community?status=invalid');
  const client = await adminClient();
  const { data, error } = await client.rpc('dx_admin_moderate_wall_report', { p_report: id, p_decision: decision });
  if (error || data !== true) redirect('/studio/community?status=failed');
  revalidatePath('/studio/community');
  revalidatePath('/studio/audit');
  redirect('/studio/community?status=saved');
}
