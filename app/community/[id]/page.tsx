import Link from 'next/link';
import { authClient } from '../../../lib/auth';
import { redirect, notFound } from 'next/navigation';
import CommunityChat from '../../../components/community-chat';
import PresenceHeartbeat from '../../../components/presence-heartbeat';
import { AvatarImage } from '../../../components/avatar-image';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import {
  addGroupMember,
  leaveConversation,
  reportCommunityItem,
  updateGroupDetails,
  setConversationNotifications,
} from '../actions';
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
  const [conversations, messages, members, membershipSettings] = await Promise.all([
    client.rpc('dx_list_conversations'),
    client.rpc('dx_list_messages', { p_conversation_id: id, p_before: null, p_limit: 80 }),
    client.rpc('dx_list_conversation_members', { p_conversation_id: id }),
    client
      .from('dx_conversation_members')
      .select('notifications_enabled')
      .eq('conversation_id', id)
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);
  if (conversations.error || messages.error || members.error) {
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
  const conversation = (conversations.data ?? []).find((c: any) => c.conversation_id === id);
  if (!conversation) notFound();
  const resolvedSearchParams = await searchParams;
  const rawQuery = resolvedSearchParams.q ?? '';
  const trimmedRawQuery = rawQuery.trim();
  const query = normalizeMemberSearch(rawQuery) ?? '';
  const search =
    conversation.kind === 'group' && query
      ? await client.rpc('dx_search_members', { p_query: query, p_limit: 10 })
      : { data: [], error: null };
  const memberIds = new Set((members.data ?? []).map((m: any) => m.user_id));
  const currentMembership = (members.data ?? []).find((m: any) => m.user_id === user.id);
  const canManageGroup =
    conversation.kind === 'group' && ['owner', 'admin'].includes(currentMembership?.role ?? '');
  const memberRows = (members.data ?? []).map((m: any) => ({
    ...m,
    avatar_url: m.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl
      : null,
  }));
  const searchRows = (search.data ?? []).map((m: any) => ({
    ...m,
    avatar_url: m.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl
      : null,
  }));
  const addableSearchRows = searchRows.filter((m: any) => !memberIds.has(m.user_id));
  const notice =
    resolvedSearchParams.status && Object.hasOwn(statusNotices, resolvedSearchParams.status)
      ? statusNotices[resolvedSearchParams.status]
      : null;

  return (
    <main>
      <PresenceHeartbeat />
      <SubNav
        label="Điều hướng trò chuyện"
        breadcrumbs={[{ href: '/community', label: 'Cộng đồng' }, { label: conversation.title }]}
        items={[
          { href: '/community', label: '← Cộng đồng' },
          { href: '/games', label: 'Trò chơi' },
          { href: '/notifications', label: 'Thông báo' },
          { href: '/account', label: 'Tài khoản' },
        ]}
      />
      <section className="conversation-heading">
        <div>
          <p className="eyebrow">东川 · MESSAGING</p>
          <h1>{conversation.title}</h1>
          <p>
            {conversation.description ||
              (conversation.kind === 'system'
                ? 'Không gian chung dành cho tất cả thành viên.'
                : 'Cuộc trò chuyện riêng tư trong Đông Xuyên.')}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <Link className="button-subtle" href="/notifications">
            Thông báo
          </Link>
          {conversation.kind !== 'system' && (
            <details className="dx-inline-confirm">
              <summary className="button-subtle">Rời cuộc trò chuyện</summary>
              <form action={leaveConversation}>
                <input type="hidden" name="conversation_id" value={id} />
                <SubmitButton className="button-subtle" pendingText="Đang rời…">
                  Xác nhận rời
                </SubmitButton>
              </form>
            </details>
          )}
        </div>
      </section>
      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`dx-status-banner ${notice.tone === 'error' ? 'is-error' : 'is-ok'}`}
        >
          {notice.text}
        </p>
      )}
      <CommunityChat
        key={user.id + id}
        conversationId={id}
        currentUserId={user.id}
        initialMessages={(messages.data ?? []) as any}
        members={memberRows as any}
        kind={conversation.kind}
      />
      <section className="panel group-management">
        <h2>Cài đặt cuộc trò chuyện</h2>
        {membershipSettings.error ? (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được cài đặt thông báo của cuộc trò chuyện.
          </p>
        ) : (
          <form action={setConversationNotifications} className="inline-setting">
            <input type="hidden" name="conversation_id" value={id} />
            <input
              type="hidden"
              name="enabled"
              value={membershipSettings.data?.notifications_enabled === false ? 'true' : 'false'}
            />
            <span>
              {membershipSettings.data?.notifications_enabled === false
                ? 'Thông báo đang tắt'
                : 'Thông báo đang bật'}
            </span>
            <SubmitButton className="button-subtle" pendingText="Đang lưu…">
              {membershipSettings.data?.notifications_enabled === false
                ? 'Bật thông báo'
                : 'Tắt thông báo'}
            </SubmitButton>
          </form>
        )}
      </section>
      {canManageGroup && (
        <section className="panel group-management">
          <h2>Quản lý nhóm</h2>
          <form action={updateGroupDetails} className="community-form">
            <input type="hidden" name="conversation_id" value={id} />
            <label>
              Tên nhóm
              <input
                name="title"
                required
                minLength={2}
                maxLength={80}
                defaultValue={conversation.title}
              />
            </label>
            <label>
              Mô tả
              <textarea
                name="description"
                maxLength={500}
                defaultValue={conversation.description}
              />
            </label>
            <SubmitButton pendingText="Đang lưu…">Lưu thông tin nhóm</SubmitButton>
          </form>
          <h3>Thêm thành viên</h3>
          <form action={`/community/${id}`} method="get" className="community-search">
            <input
              name="q"
              minLength={2}
              maxLength={80}
              defaultValue={trimmedRawQuery}
              placeholder="Tìm thành viên để thêm"
              aria-label="Tìm thành viên để thêm vào nhóm"
            />
            <SubmitButton pendingText="Đang tìm…">Tìm</SubmitButton>
            {trimmedRawQuery.length > 0 && (
              <Link className="button-subtle" href={`/community/${id}`}>
                Xóa tìm kiếm
              </Link>
            )}
          </form>
          {trimmedRawQuery.length > 0 && !query && (
            <p className="muted" role="status">
              Vui lòng nhập ít nhất 2 ký tự để tìm thành viên.
            </p>
          )}
          {search.error && (
            <p role="alert" className="dx-status-banner is-error">
              Không thể tìm thành viên. Vui lòng thử lại.
            </p>
          )}
          {addableSearchRows.map((m: any) => (
            <div className="member-result" key={m.user_id}>
              <AvatarImage
                src={m.avatar_url}
                alt={m.display_name}
                fallbackText={[...(m.display_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨'}
                className="member-result-avatar"
                fallbackClassName="member-avatar"
                width={40}
                height={40}
              />
              <strong>
                <Link href={`/members/${m.user_id}`}>{m.display_name}</Link>
              </strong>
              <form action={addGroupMember}>
                <input type="hidden" name="conversation_id" value={id} />
                <input type="hidden" name="user_id" value={m.user_id} />
                <SubmitButton pendingText="Đang thêm…">Thêm vào nhóm</SubmitButton>
              </form>
            </div>
          ))}
          {query && !search.error && addableSearchRows.length === 0 && (
            <p className="muted">
              {searchRows.length > 0
                ? 'Thành viên phù hợp đều đã có trong nhóm.'
                : 'Không tìm thấy thành viên phù hợp.'}
            </p>
          )}
        </section>
      )}
      {conversation.kind !== 'system' && (
        <section className="panel report-panel">
          <h2>Báo cáo cuộc trò chuyện</h2>
          <form action={reportCommunityItem} className="community-form">
            <input type="hidden" name="target_type" value="conversation" />
            <input type="hidden" name="target_id" value={id} />
            <label>
              Lý do
              <select name="reason">
                <option>Spam</option>
                <option>Quấy rối</option>
                <option>Nội dung không phù hợp</option>
                <option>Giả mạo</option>
                <option>Khác</option>
              </select>
            </label>
            <label>
              Chi tiết
              <textarea name="details" maxLength={1000} />
            </label>
            <SubmitButton className="button-subtle" pendingText="Đang gửi…">
              Gửi báo cáo
            </SubmitButton>
          </form>
        </section>
      )}
    </main>
  );
}
