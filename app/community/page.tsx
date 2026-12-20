import Link from 'next/link';
import CommunitySync from '../../components/community-sync';
import CommunityConversationFilter, {
  type CommunityConversationItem,
} from '../../components/community-conversation-filter';
import { AvatarImage } from '../../components/avatar-image';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import { authClient } from '../../lib/auth';
import { redirect } from 'next/navigation';
import {
  createGroup,
  startDirect,
  sendFriendRequest,
  respondFriendRequest,
  removeFriend,
  unblockMember,
} from './actions';
import PresenceHeartbeat from '../../components/presence-heartbeat';

type SearchParams = Promise<{ q?: string; status?: string }>;

const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const errorStatuses = new Set([
  'friend_failed',
  'unfriend_failed',
  'group_failed',
  'invalid',
  'unavailable',
  'block_failed',
  'unblock_failed',
  'report_failed',
]);

function initialOf(name: string | null | undefined) {
  return [...(name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨';
}

export default async function CommunityPage({ searchParams }: { searchParams: SearchParams }) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const params = await searchParams;
  const [conversations, friends, requests, blocked] = await Promise.all([
    client.rpc('dx_list_conversations'),
    client.rpc('dx_list_friends'),
    client.rpc('dx_list_friend_requests'),
    client.rpc('dx_list_blocked_users'),
  ]);
  await client.rpc('dx_touch_presence');
  const query = (params.q ?? '').trim();
  const search =
    query.length >= 2
      ? await client.rpc('dx_search_members', { p_query: query, p_limit: 20 })
      : { data: [], error: null };
  const searchRows = (search.data ?? []).map((m: any) => ({
    ...m,
    avatar_url: m.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl
      : null,
  }));
  const friendRows = (friends.data ?? []).map((f: any) => ({
    ...f,
    avatar_url: f.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(f.avatar_path).data.publicUrl
      : null,
  }));
  const conversationRows: CommunityConversationItem[] = (conversations.data ?? []).map((c: any) => ({
    conversation_id: c.conversation_id,
    kind: c.kind,
    title: c.title,
    description: c.description ?? null,
    last_message_at: c.last_message_at ?? null,
    last_message_label: c.last_message_at
      ? timeFormatter.format(new Date(c.last_message_at))
      : null,
    last_message_preview: c.last_message_preview ?? null,
    unread_count: c.unread_count ?? 0,
    member_count: c.member_count ?? 0,
  }));

  const statusText: Record<string, string> = {
    place_shared: 'Đã chia sẻ địa điểm vào cuộc trò chuyện.',
    friend_sent: 'Đã gửi lời mời kết bạn.',
    friend_failed: 'Không thể cập nhật kết bạn.',
    friend_accepted: 'Đã chấp nhận lời mời kết bạn.',
    friend_rejected: 'Đã từ chối lời mời kết bạn.',
    unfriended: 'Đã cập nhật danh sách bạn bè.',
    unfriend_failed: 'Không thể hủy kết bạn hoặc lời mời.',
    group_failed: 'Không thể tạo nhóm.',
    invalid: 'Thông tin chưa hợp lệ.',
    unavailable: 'Không thể bắt đầu cuộc trò chuyện với thành viên này.',
    blocked: 'Đã chặn thành viên.',
    block_failed: 'Không thể chặn thành viên.',
    unblocked: 'Đã bỏ chặn thành viên.',
    unblock_failed: 'Không thể bỏ chặn thành viên.',
    reported: 'Đã gửi báo cáo cho quản trị viên.',
    report_failed: 'Không thể gửi báo cáo.',
  };
  const pending = (requests.data ?? []).map((n: any) => ({
    ...n,
    avatar_url: n.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(n.avatar_path).data.publicUrl
      : null,
  }));
  const blockedRows = (blocked.data ?? []).map((b: any) => ({
    ...b,
    avatar_url: b.avatar_path
      ? client.storage.from('dx-member-media').getPublicUrl(b.avatar_path).data.publicUrl
      : null,
  }));
  const activeStatus = params.status && Object.hasOwn(statusText, params.status) ? params.status : null;
  const isErrorStatus = activeStatus ? errorStatuses.has(activeStatus) : false;

  return (
    <main>
      <PresenceHeartbeat />
      <CommunitySync userId={user.id} label="Đồng bộ cộng đồng" />
      <SubNav
        label="Điều hướng cộng đồng"
        items={[
          { href: '/community', label: 'Cộng đồng', active: true },
          { href: `/members/${user.id}`, label: 'Tường cá nhân' },
          { href: '/notifications', label: 'Thông báo' },
          { href: '/account', label: 'Tài khoản' },
        ]}
      />
      <section className="community-heading">
        <div>
          <p className="eyebrow">东川 · COMMUNITY</p>
          <h1>Cộng đồng Đông Xuyên</h1>
          <p>Kết nối, trò chuyện và cùng khám phá.</p>
          <p style={{ marginTop: 8 }}>
            <Link href="/notifications">Xem thông báo mới</Link>
          </p>
        </div>
      </section>
      {activeStatus && (
        <p
          role={isErrorStatus ? 'alert' : 'status'}
          className={`dx-status-banner ${isErrorStatus ? 'is-error' : 'is-ok'}`}
        >
          {statusText[activeStatus]}
        </p>
      )}
      <div className="community-layout">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Cuộc trò chuyện</h2>
              <p>Nhóm chung, nhóm riêng và tin nhắn cá nhân.</p>
            </div>
          </div>
          {conversations.error ? (
            <p role="alert" className="dx-status-banner is-error">
              Chưa tải được danh sách cuộc trò chuyện.
            </p>
          ) : (
            <CommunityConversationFilter conversations={conversationRows} />
          )}
        </section>
        <aside className="community-side">
          <section className="panel">
            <h2>Tạo nhóm riêng</h2>
            <form action={createGroup} className="community-form">
              <label>
                Tên nhóm
                <input
                  name="title"
                  minLength={2}
                  maxLength={80}
                  required
                  placeholder="Ví dụ: Hội bạn thân"
                />
              </label>
              <label>
                Mô tả
                <textarea name="description" maxLength={500} placeholder="Giới thiệu về nhóm" />
              </label>
              <SubmitButton pendingText="Đang tạo nhóm…">Tạo nhóm</SubmitButton>
            </form>
          </section>
          <section className="panel">
            <h2>Tìm thành viên</h2>
            <form action="/community" method="get" className="community-search">
              <input
                name="q"
                minLength={2}
                maxLength={80}
                defaultValue={query}
                placeholder="Nhập tên thành viên"
                aria-label="Tìm thành viên"
              />
              <SubmitButton pendingText="Đang tìm…">Tìm</SubmitButton>
              {query.length > 0 && (
                <Link className="button-subtle" href="/community">
                  Xóa tìm kiếm
                </Link>
              )}
            </form>
            {query.length > 0 && query.length < 2 && (
              <p className="muted" role="status">
                Vui lòng nhập ít nhất 2 ký tự để tìm thành viên.
              </p>
            )}
            {search.error && (
              <p role="alert" className="dx-status-banner is-error">
                Không thể tìm thành viên.
              </p>
            )}
            {searchRows.map((m: any) => (
              <div className="member-result" key={m.user_id}>
                <AvatarImage
                  src={m.avatar_url}
                  alt={m.display_name}
                  fallbackText={initialOf(m.display_name)}
                  className="member-result-avatar"
                  fallbackClassName="member-avatar"
                  width={40}
                  height={40}
                />
                <div className="member-result-copy">
                  <strong>
                    <Link href={`/members/${m.user_id}`}>{m.display_name}</Link>
                  </strong>
                  <small>{m.quote || 'Thành viên Đông Xuyên'}</small>
                </div>
                <form action={startDirect}>
                  <input type="hidden" name="user_id" value={m.user_id} />
                  <SubmitButton
                    aria-label={`Nhắn tin ${m.display_name}`}
                    pendingText="Đang mở…"
                  >
                    Nhắn tin
                  </SubmitButton>
                </form>
                {(() => {
                  const relation = m.relationship_status ?? m.friend_status ?? 'none';
                  if (relation === 'accepted') {
                    return <small>Bạn bè</small>;
                  }
                  if (relation === 'pending_incoming') {
                    return (
                      <>
                        <form action={respondFriendRequest}>
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <input type="hidden" name="accept" value="true" />
                          <SubmitButton pendingText="Đang xử lý…">Chấp nhận</SubmitButton>
                        </form>
                        <form action={respondFriendRequest}>
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <input type="hidden" name="accept" value="false" />
                          <SubmitButton className="button-subtle" pendingText="Đang xử lý…">
                            Từ chối
                          </SubmitButton>
                        </form>
                      </>
                    );
                  }
                  if (relation === 'pending_outgoing' || relation === 'pending') {
                    return (
                      <>
                        <small>Đã gửi lời mời</small>
                        <form action={removeFriend}>
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <SubmitButton className="button-subtle" pendingText="Đang hủy…">
                            Hủy lời mời
                          </SubmitButton>
                        </form>
                      </>
                    );
                  }
                  return (
                    <form action={sendFriendRequest}>
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <SubmitButton className="button-subtle" pendingText="Đang gửi…">
                        Kết bạn
                      </SubmitButton>
                    </form>
                  );
                })()}
              </div>
            ))}
            {query.length >= 2 && !search.data?.length && !search.error && (
              <p>Không tìm thấy thành viên phù hợp.</p>
            )}
          </section>
          <section className="panel">
            <h2>Bạn bè</h2>
            {friends.error ? (
              <p role="alert" className="dx-status-banner is-error">
                Chưa tải được danh sách bạn bè.
              </p>
            ) : (
              friendRows.map((f: any) => (
                <div className="friend-row" key={f.user_id}>
                  <AvatarImage
                    src={f.avatar_url}
                    alt={f.display_name}
                    fallbackText={initialOf(f.display_name)}
                    className="member-result-avatar"
                    fallbackClassName="member-avatar"
                    width={40}
                    height={40}
                  />
                  <span>
                    <Link href={`/members/${f.user_id}`}>{f.display_name}</Link>
                  </span>
                  <form action={startDirect}>
                    <input type="hidden" name="user_id" value={f.user_id} />
                    <SubmitButton className="button-subtle" pendingText="Đang mở…">
                      Nhắn tin
                    </SubmitButton>
                  </form>
                  <details className="dx-inline-confirm">
                    <summary className="button-subtle">Hủy kết bạn</summary>
                    <form action={removeFriend}>
                      <input type="hidden" name="user_id" value={f.user_id} />
                      <SubmitButton className="button-subtle" pendingText="Đang hủy…">
                        Xác nhận hủy kết bạn
                      </SubmitButton>
                    </form>
                  </details>
                </div>
              ))
            )}
            {!friends.error && !friends.data?.length && (
              <p className="muted">Danh sách bạn bè đang trống.</p>
            )}
          </section>
          {(requests.error || pending.length > 0) && (
            <section className="panel">
              <h2>Lời mời kết bạn</h2>
              {requests.error ? (
                <p role="alert" className="dx-status-banner is-error">
                  Chưa tải được lời mời kết bạn.
                </p>
              ) : (
                pending.map((n: any) => (
                  <div className="friend-row" key={n.requester_id}>
                    <AvatarImage
                      src={n.avatar_url}
                      alt={n.display_name}
                      fallbackText={initialOf(n.display_name)}
                      className="member-result-avatar"
                      fallbackClassName="member-avatar"
                      width={40}
                      height={40}
                    />
                    <Link href={`/members/${n.requester_id}`}>{n.display_name}</Link>
                    <form action={respondFriendRequest}>
                      <input type="hidden" name="user_id" value={n.requester_id} />
                      <input type="hidden" name="accept" value="true" />
                      <SubmitButton pendingText="Đang xử lý…">Chấp nhận</SubmitButton>
                    </form>
                    <form action={respondFriendRequest}>
                      <input type="hidden" name="user_id" value={n.requester_id} />
                      <input type="hidden" name="accept" value="false" />
                      <SubmitButton className="button-subtle" pendingText="Đang xử lý…">
                        Từ chối
                      </SubmitButton>
                    </form>
                  </div>
                ))
              )}
            </section>
          )}
          {(blocked.error || blockedRows.length > 0) && (
            <section className="panel">
              <h2>Đã chặn</h2>
              {blocked.error ? (
                <p role="alert" className="dx-status-banner is-error">
                  Chưa tải được danh sách đã chặn.
                </p>
              ) : (
                blockedRows.map((b: any) => (
                  <div className="friend-row" key={b.user_id}>
                    <AvatarImage
                      src={b.avatar_url}
                      alt={b.display_name}
                      fallbackText={initialOf(b.display_name)}
                      className="member-result-avatar"
                      fallbackClassName="member-avatar"
                      width={40}
                      height={40}
                    />
                    <span>{b.display_name}</span>
                    <details className="dx-inline-confirm">
                      <summary className="button-subtle">Bỏ chặn</summary>
                      <form action={unblockMember}>
                        <input type="hidden" name="user_id" value={b.user_id} />
                        <SubmitButton className="button-subtle" pendingText="Đang xử lý…">
                          Xác nhận bỏ chặn
                        </SubmitButton>
                      </form>
                    </details>
                  </div>
                ))
              )}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
