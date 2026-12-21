import Link from 'next/link';
import { authClient } from '../../../lib/auth';
import { redirect, notFound } from 'next/navigation';
import ChatWorkspace from '../../../components/chat-workspace';
import { chatData, photos } from '../../../lib/chat-data';
import '../tea.css';
import PresenceHeartbeat from '../../../components/presence-heartbeat';
import { SubNav } from '../../../components/sub-nav';
import { isCommunityUuid, normalizeMemberSearch } from '../../../lib/community-security';

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ status?: string; q?: string }>;

const statusNotices: Record<string, { text: string; tone: 'ok' | 'error' }> = {
  invited: { text: 'Đã thêm thành viên vào nhóm.', tone: 'ok' },
  send_failed: {
    text: 'Không gửi được tin nhắn. Có thể thành viên đã rời cuộc trò chuyện hoặc chặn liên lạc.',
    tone: 'error',
  },
  leave_failed: { text: 'Không thể rời cuộc trò chuyện này.', tone: 'error' },
  invite_failed: {
    text: 'Không thể thêm thành viên. Hãy kiểm tra quyền và trạng thái chặn.',
    tone: 'error',
  },
  group_updated: { text: 'Đã cập nhật cuộc trò chuyện.', tone: 'ok' },
  member_removed: { text: 'Đã cập nhật cuộc trò chuyện.', tone: 'ok' },
  notification_saved: { text: 'Đã cập nhật cuộc trò chuyện.', tone: 'ok' },
  role_saved: { text: 'Đã cập nhật cuộc trò chuyện.', tone: 'ok' },
  edit_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  delete_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  remove_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  group_update_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  notification_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  role_failed: {
    text: 'Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.',
    tone: 'error',
  },
  transferred: {
    text: 'Đã bàn giao quyền chủ nhóm. Bạn vẫn là quản trị viên nhóm.',
    tone: 'ok',
  },
  transfer_failed: {
    text: 'Không thể bàn giao. Hãy kiểm tra lại quyền và thành viên nhận bàn giao.',
    tone: 'error',
  },
  reported: { text: 'Đã gửi báo cáo cho quản trị viên.', tone: 'ok' },
  report_failed: { text: 'Không thể gửi báo cáo.', tone: 'error' },
};

export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  if (!isCommunityUuid(id)) notFound();
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const initial = await chatData(client, user.id, id);
  if (!initial) {
    return (
      <main>
        <PresenceHeartbeat />
        <SubNav
          label="Điều hướng trò chuyện"
          breadcrumbs={[{ href: '/community', label: 'Cộng đồng' }, { label: 'Cuộc trò chuyện' }]}
          items={[
            { href: '/community', label: '← Cộng đồng' },
            { href: '/games', label: 'Trò chơi' },
            { href: '/notifications', label: 'Thông báo' },
            { href: '/account', label: 'Tài khoản' },
          ]}
        />
        <section className="panel" style={{ padding: 24, display: 'grid', gap: 14 }}>
          <p className="eyebrow">东川 · MESSAGING</p>
          <h1>Không thể tải cuộc trò chuyện</h1>
          <p role="alert" className="dx-status-banner is-error">
            Đã xảy ra lỗi khi tải dữ liệu cuộc trò chuyện. Vui lòng thử lại.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link className="button-subtle" href={`/community/${id}`}>
              Thử lại
            </Link>
            <Link className="button-subtle" href="/community">
              ← Quay lại Cộng đồng
            </Link>
          </div>
        </section>
      </main>
    );
  }
  if (!initial.window || initial.denied) notFound();
  const conversation = initial.rooms.find((c) => c.conversation_id === id)!;
  const canManageGroup =
    conversation.kind === 'group' &&
    initial.window.members.some((m) => m.user_id === user.id && ['owner', 'admin'].includes(m.role));
  const paramsData = await searchParams;
  const trimmedRawQuery = typeof paramsData.q === 'string' ? paramsData.q.trim() : '';
  const query = normalizeMemberSearch(trimmedRawQuery) ?? '';
  const search =
    canManageGroup && query
      ? await client.rpc('dx_search_members', { p_query: query, p_limit: 10 })
      : { data: [], error: null };
  const rows = (search.data ?? []).map(
    (m: { user_id: string; display_name: string; avatar_path?: string | null }) => ({
      user_id: m.user_id,
      display_name: m.display_name,
      avatar_url: photos(client, m.avatar_path),
    }),
  );
  const status = paramsData.status;
  const notice = status && Object.hasOwn(statusNotices, status) ? statusNotices[status] : null;
  return (
    <main className="tea-page">
      <PresenceHeartbeat />
      <ChatWorkspace
        key={user.id + id}
        initial={initial}
        search={{ query, trimmedRawQuery, rows, error: !!search.error }}
        notice={notice}
        notifications={<Link href="/notifications">Thông báo</Link>}
      />
    </main>
  );
}
