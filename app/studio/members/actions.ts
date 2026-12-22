'use server';
import { createClient } from '@supabase/supabase-js';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { readSupabasePublicConfig } from '../../../lib/runtime-config';

export type Member = {
  member_id: string;
  display_name: string;
  protected: boolean;
  locked: boolean;
  reason: string | null;
  revision: number;
};
type Client = Awaited<ReturnType<typeof authClient>>;
type Result = {
  ok: boolean;
  message: string;
  member?: Member;
  deleted?: boolean;
  pendingMedia?: boolean;
  stale?: boolean;
};

async function requireStudio() {
  const client = await authClient(true);
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at || !user.email) return null;
  const [active, admin] = await Promise.all([client.rpc('dx_session_active'), client.rpc('dx_is_admin')]);
  return !active.error && !admin.error && active.data === true && admin.data === true
    ? { client, user }
    : null;
}

export async function findMembers(q: string, locked: boolean, after: string | null, report: string | null) {
  if (
    typeof q !== 'string' ||
    q.length > 60 ||
    typeof locked !== 'boolean' ||
    (after !== null && !isCommunityUuid(after)) ||
    (report !== null && !isCommunityUuid(report))
  )
    return null;
  const session = await requireStudio();
  if (!session) return null;
  const result = await session.client.rpc('dx_admin_members', {
    p_query: q.trim(),
    p_after: after,
    p_report: report,
    p_locked: locked,
  });
  return result.error || !Array.isArray(result.data) ? null : (result.data as Member[]);
}

async function purge(client: Client, member: string | null) {
  // RLS independently limits Storage access to prefixes of erased principals.
  try {
    const list = () => client.rpc('dx_admin_pending_media', { p_member: member });
    const batch = await list();
    if (batch.error || !Array.isArray(batch.data)) return false;
    if (!batch.data.length) return true;
    const paths = batch.data.map((x: { object_path: string }) => x.object_path);
    if (
      paths.some(
        (path: string) =>
          !isCommunityUuid(path.split('/')[0]) ||
          path.includes('..') ||
          (member && !path.startsWith(member + '/')),
      )
    )
      return false;
    const result = await client.storage.from('dx-member-media').remove(paths);
    if (result.error) return false;
    const rest = await list();
    return !rest.error && rest.data?.length === 0;
  } catch {
    return false;
  }
}
export async function finishMediaCleanup() {
  const session = await requireStudio();
  return !!session && purge(session.client, null);
}

export async function moderate(form: FormData): Promise<Result> {
  const member = form.get('member'),
    revision = String(form.get('revision') ?? '');
  const decision = String(form.get('decision') ?? ''),
    report = form.get('report') || null;
  const reason = String(form.get('reason') ?? '').trim();
  const fail = (message: string): Result => ({ ok: false, message });
  const conflict: Result = {
    ok: false,
    stale: true,
    message: 'Tài khoản vừa thay đổi. Hãy kiểm tra lại trước khi thao tác.',
  };
  if (
    !isCommunityUuid(member) ||
    !/^\d{1,9}$/.test(revision) ||
    !['lock', 'unlock', 'revoke', 'delete'].includes(decision) ||
    reason.length < 3 ||
    reason.length > 300 ||
    (report && (!isCommunityUuid(report) || decision !== 'lock'))
  )
    return fail('Kiểm tra thao tác và lý do từ 3 đến 300 ký tự.');
  const session = await requireStudio();
  if (!session || session.user.id === member) return fail('Bạn không thể thực hiện thao tác này.');
  const { client, user } = session;
  if (decision === 'delete') {
    if (process.env.DX_ALLOW_PERMANENT_DELETE !== 'true') {
      return fail('Xóa vĩnh viễn qua Studio đang tạm khóa trên môi trường này (chưa bật backup tự động/PITR). Vui lòng xử lý yêu cầu xóa dữ liệu cá nhân theo quy trình vận hành riêng.');
    }
    const key = form.get('request'),
      confirmation = form.get('confirmation'),
      password = form.get('password');
    if (
      !isCommunityUuid(key) ||
      confirmation !== 'XÓA ' + member.slice(-8) ||
      typeof password !== 'string' ||
      !password ||
      password.length > 128
    )
      return fail('Kiểm tra mã xác nhận và mật khẩu quản trị.');
    const config = readSupabasePublicConfig(process.env, process.env.NODE_ENV === 'production');
    if (!config) return fail('Chưa thể xác thực lại.');
    const begin = await client.rpc('dx_admin_begin_deletion', {
      p_member: member,
      p_revision: Number(revision),
      p_request: key,
      p_confirmation: confirmation,
    });
    if (begin.error?.code === '40001') return conflict;
    if (begin.error || !['pending', 'done'].includes(begin.data))
      return fail('Tài khoản được bảo vệ hoặc phiên đã hết hạn.');
    if (begin.data === 'pending') {
      // No persistence, service key, cookie swap or password in the database RPC.
      const proof = createClient(config.url, config.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      try {
        const auth = await proof.auth.signInWithPassword({ email: user.email!, password });
        if (auth.error || !auth.data.session || auth.data.user?.id !== user.id)
          return fail('Không thể xác thực lại. Kiểm tra mật khẩu của bạn.');
        const removed = await proof.rpc('dx_admin_delete_member', {
          p_member: member,
          p_request: key,
          p_reason: reason,
        });
        if (removed.error?.code === '40001') return conflict;
        if (removed.error || removed.data !== true)
          return fail('Chưa xác nhận xóa. Kiểm tra quyền và thử lại cùng yêu cầu.');
      } finally {
        await proof.auth.signOut({ scope: 'local' }).catch(() => {});
      }
    }
    const cleared = await purge(client, member);
    return {
      ok: true,
      deleted: true,
      pendingMedia: !cleared,
      message: cleared
        ? 'Đã xóa tài khoản và ghi nhật ký.'
        : 'Đã xóa tài khoản. Còn tệp cần dọn trong Tổng quan.',
    };
  }
  const saved = await client.rpc('dx_admin_moderate', {
    p_member: member,
    p_revision: Number(revision),
    p_action: decision,
    p_reason: reason,
    p_report: report,
  });
  if (saved.error?.code === '40001') return conflict;
  if (saved.error || saved.data !== Number(revision) + 1)
    return fail('Chưa cập nhật được. Kiểm tra quyền và trạng thái báo cáo.');
  const row = await client.rpc('dx_admin_members', {
    p_query: member,
    p_locked: false,
    p_after: null,
    p_report: null,
  });
  return {
    ok: true,
    message: 'Đã cập nhật và ghi nhật ký.',
    member: row.data?.find((m: Member) => m.member_id === member),
  };
}
