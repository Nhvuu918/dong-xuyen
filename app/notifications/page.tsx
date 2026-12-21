import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authClient } from '../../lib/auth';
import CommunitySync from '../../components/notification-sync';
import { SubNav } from '../../components/sub-nav';
import { SubmitButton } from '../../components/submit-button';
import { markAllNotificationsRead, markNotificationRead } from './actions';
import { isCommunityUuid } from '../../lib/community-security';
import { wallId } from '../../lib/wall';

export const dynamic = 'force-dynamic';

type NotificationItem = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  kind: string;
  entity_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
};

const iconByKind: Record<string, string> = {
  friend_request: '♡',
  friend_accepted: '❀',
  message: '✉',
  group_invite: '群',
  system: '梨',
  coin_received: '◈',
  store_item_received: '✧',
  game_result: '棋',
  achievement_unlocked: '徽',
  wall_comment: '💬',
  wall_reaction: '♥',
};

const wallReactionLabels: Record<string, string> = {
  heart: 'Yêu thích',
  flower: 'Tặng hoa',
  clap: 'Vỗ tay',
};

function describe(item: NotificationItem, viewerId: string) {
  const actor = item.actor_name || 'Đông Xuyên';
  const payload = item.payload ?? {};
  switch (item.kind) {
    case 'friend_request':
      return {
        title: `${actor} đã gửi lời mời kết bạn`,
        detail: 'Mở hồ sơ thành viên hoặc Cộng đồng để phản hồi lời mời.',
        href: item.actor_id ? `/members/${item.actor_id}` : '/community',
      };
    case 'friend_accepted':
      return {
        title: `${actor} đã chấp nhận lời mời kết bạn`,
        detail: 'Hai bạn hiện đã kết nối trên Đông Xuyên.',
        href: item.actor_id ? `/members/${item.actor_id}` : '/community',
      };
    case 'message':
      return {
        title: `${actor} đã gửi tin nhắn mới`,
        detail: 'Mở cuộc trò chuyện để xem nội dung.',
        href: item.entity_id ? `/community/${item.entity_id}` : '/community',
      };
    case 'group_invite':
      return {
        title: `${actor} đã thêm bạn vào nhóm`,
        detail: String(payload.title ?? 'Một nhóm trò chuyện mới'),
        href: item.entity_id ? `/community/${item.entity_id}` : '/community',
      };
    case 'coin_received':
      return {
        title: `Bạn vừa nhận ${Number(payload.amount_coins ?? 0).toLocaleString('vi-VN')} Coin`,
        detail: payload.note ? String(payload.note) : `Người gửi: ${actor}`,
        href: '/store/wallet',
      };
    case 'store_item_received':
      return {
        title: payload.gifted ? `${actor} đã tặng bạn một vật phẩm` : 'Mua vật phẩm thành công',
        detail: String(payload.title ?? 'Vật phẩm số trong cửa hàng'),
        href: isCommunityUuid(item.entity_id) ? '/store/orders?order='+item.entity_id+'#bien-nhan' : '/store/orders',
      };
    case 'game_result': {
      const result =
        payload.result === 'win'
          ? 'Chiến thắng'
          : payload.result === 'draw'
            ? 'Hòa'
            : 'Kết thúc ván đấu';
      const game = payload.game_key === 'gomoku' ? 'Cờ Caro' : 'Cờ XO';
      return {
        title: `${game}: ${result}`,
        detail: 'Kết quả và phần thưởng đã được cập nhật trong Game Center.',
        href: '/games',
      };
    }
    case 'achievement_unlocked':
      return {
        title: `Mở khóa huy hiệu: ${String(payload.title ?? 'Thành tích mới')}`,
        detail: String(payload.description ?? 'Bạn vừa đạt được một cột mốc mới.'),
        href: '/games',
      };
    case 'wall_comment': {
      const postId = wallId(payload.post_id);
      const ownerId = isCommunityUuid(payload.owner_id) ? String(payload.owner_id) : viewerId;
      return {
        title: `${actor} đã bình luận trên bài viết của bạn`,
        detail: 'Mở tường nhà để xem và phản hồi bình luận.',
        href: postId ? `/members/${ownerId}?thread=${postId}#post-${postId}` : `/members/${ownerId}#wall`,
      };
    }
    case 'wall_reaction': {
      const postId = wallId(payload.post_id);
      const ownerId = isCommunityUuid(payload.owner_id) ? String(payload.owner_id) : viewerId;
      const reactionLabel = wallReactionLabels[String(payload.reaction ?? '')] ?? 'cảm xúc';
      return {
        title: `${actor} đã bày tỏ ${reactionLabel} với bài viết của bạn`,
        detail: 'Mở tường nhà để xem bài viết.',
        href: postId ? `/members/${ownerId}#post-${postId}` : `/members/${ownerId}#wall`,
      };
    }
    default:
      return {
        title: 'Thông báo từ Đông Xuyên',
        detail: String(payload.message ?? payload.title ?? 'Có cập nhật mới dành cho bạn.'),
        href: '/community',
      };
  }
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    before?: string;
    cursor?: string;
    category?: string;
    unread?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const params = await searchParams;
  const cursorAt =
    typeof params.before === 'string' && Number.isFinite(Date.parse(params.before))
      ? params.before
      : null;
  const cursorId =
    typeof params.cursor === 'string' && isCommunityUuid(params.cursor) ? params.cursor : null;
  const hasCursor = Boolean(cursorAt && cursorId);
  const categories = new Set([
    'all',
    'friends',
    'messages',
    'groups',
    'economy',
    'games',
    'wall',
    'system',
  ]);
  const category = categories.has(params.category ?? '') ? params.category! : 'all';
  const unreadOnly = params.unread === '1';
  const validDate = (value?: string) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
      ? value
      : null;
  };
  const rawFrom = typeof params.from === 'string' ? params.from : '';
  const rawTo = typeof params.to === 'string' ? params.to : '';
  const from = validDate(rawFrom);
  const to = validDate(rawTo);
  const invalidDateInput = Boolean((rawFrom && !from) || (rawTo && !to));
  const rangeDays =
    from && to ? (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 : 0;
  const hasValidRange = !(from && to && (to < from || rangeDays > 366));
  const isInvalidDateRange = invalidDateInput || !hasValidRange;
  const filterFrom = hasValidRange ? from : null;
  const filterTo = hasValidRange ? to : null;
  const result = isInvalidDateRange
    ? { data: null, error: null }
    : await client.rpc('dx_notification_center_search', {
        p_category: category,
        p_unread_only: unreadOnly,
        p_from: filterFrom,
        p_to: filterTo,
        p_limit: 50,
        p_before_created_at: hasCursor ? cursorAt : null,
        p_before_id: hasCursor ? cursorId : null,
      });
  const data =
    result.data && typeof result.data === 'object'
      ? (result.data as { items?: NotificationItem[]; unread_count?: number; has_more?: boolean })
      : {};
  const items = Array.isArray(data.items) ? data.items : [];
  const unread = Number(data.unread_count ?? 0);
  const statusText: Record<string, string> = {
    read_failed: 'Chưa thể cập nhật trạng thái đã đọc. Vui lòng thử lại.',
    invalid: 'Thông báo không hợp lệ.',
  };
  const lastItem = items.at(-1);
  const olderParams = new URLSearchParams();
  if (category !== 'all') olderParams.set('category', category);
  if (unreadOnly) olderParams.set('unread', '1');
  if (filterFrom) olderParams.set('from', filterFrom);
  if (filterTo) olderParams.set('to', filterTo);
  if (lastItem) {
    olderParams.set('before', lastItem.created_at);
    olderParams.set('cursor', lastItem.id);
  }
  const olderHref = data.has_more && lastItem ? `/notifications?${olderParams.toString()}` : null;
  const newestParams = new URLSearchParams(olderParams);
  newestParams.delete('before');
  newestParams.delete('cursor');
  const newestQuery = newestParams.toString();
  const newestHref = newestQuery ? `/notifications?${newestQuery}` : '/notifications';
  const currentParams = new URLSearchParams(newestParams);
  if (hasCursor && cursorAt && cursorId) {
    currentParams.set('before', cursorAt);
    currentParams.set('cursor', cursorId);
  }
  const currentQuery = currentParams.toString();
  const currentReturnTo = currentQuery ? `/notifications?${currentQuery}` : '/notifications';

  return (
    <main>
      <CommunitySync userId={user.id} label="Đồng bộ thông báo" />
      <SubNav
        label="Điều hướng thông báo"
        items={[
          { href: '/notifications', label: 'Thông báo', active: true },
          { href: '/notifications/settings', label: 'Cài đặt thông báo' },
          { href: '/community', label: 'Cộng đồng' },
          { href: `/members/${user.id}`, label: 'Tường nhà' },
          { href: '/account', label: 'Tài khoản' },
        ]}
      />
      <section className="notification-hero panel">
        <div>
          <p className="eyebrow">东川 · ACTIVITY CENTER</p>
          <h1>Trung tâm thông báo</h1>
          <p>Tin nhắn, lời mời, Coin, vật phẩm và thành tích của bạn được gom tại đây.</p>
          <Link className="notification-settings-link" href="/notifications/settings">
            ⚙ Cài đặt loại thông báo
          </Link>
        </div>
        <div className="notification-count">
          <strong>{isInvalidDateRange ? '—' : unread.toLocaleString('vi-VN')}</strong>
          <span>chưa đọc</span>
        </div>
      </section>
      {params.status && statusText[params.status] && (
        <p role="alert" className="dx-status-banner is-error">
          {statusText[params.status]}
        </p>
      )}
      <section className="panel notification-panel">
        <div className="section-heading">
          <div>
            <h2>Hoạt động gần đây</h2>
            <p>Mới nhất trước · Tự đồng bộ khi có thông báo mới.</p>
          </div>
          {unread > 0 && (
            <form action={markAllNotificationsRead}>
              <input type="hidden" name="return_to" value={currentReturnTo} />
              <SubmitButton className="button-subtle" pendingText="Đang cập nhật…">
                Đánh dấu tất cả đã đọc
              </SubmitButton>
            </form>
          )}
        </div>
        <form method="get" className="notification-filter" aria-label="Lọc thông báo">
          <label>
            Loại hoạt động
            <select name="category" defaultValue={category}>
              <option value="all">Tất cả hoạt động</option>
              <option value="friends">Bạn bè</option>
              <option value="messages">Tin nhắn</option>
              <option value="groups">Nhóm</option>
              <option value="economy">Coin &amp; cửa hàng</option>
              <option value="games">Trò chơi &amp; thành tích</option>
              <option value="wall">Tường nhà</option>
              <option value="system">Hệ thống</option>
            </select>
          </label>
          <label>
            Từ ngày
            <input type="date" name="from" defaultValue={from ?? rawFrom} />
          </label>
          <label>
            Đến ngày
            <input type="date" name="to" defaultValue={to ?? rawTo} />
          </label>
          <label className="notification-unread-filter">
            <input type="checkbox" name="unread" value="1" defaultChecked={unreadOnly} /> Chỉ chưa đọc
          </label>
          <SubmitButton className="button-subtle" pendingText="Đang lọc…">
            Lọc
          </SubmitButton>
          <Link className="filter-reset" href="/notifications">
            Đặt lại
          </Link>
        </form>
        {isInvalidDateRange && (
          <p role="alert" className="dx-status-banner is-error">
            Khoảng ngày không hợp lệ. Hãy nhập ngày hợp lệ và bảo đảm ngày kết thúc bằng hoặc sau
            ngày bắt đầu (tối đa 366 ngày).
          </p>
        )}
        {isInvalidDateRange ? null : result.error ? (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được thông báo. Vui lòng tải lại trang sau ít phút.
          </p>
        ) : items.length === 0 ? (
          <div className="notification-empty">
            <span aria-hidden="true">梨</span>
            <h3>Chưa có thông báo</h3>
            <p>
              Khi có lời mời, tin nhắn, phần thưởng hoặc vật phẩm mới, chúng sẽ xuất hiện ở đây.
            </p>
          </div>
        ) : (
          <div className="notification-list">
            {items.map((item) => {
              const info = describe(item, user.id);
              return (
                <article
                  className={`notification-row${item.read_at ? '' : ' is-unread'}`}
                  key={item.id}
                >
                  <span className="notification-icon" aria-hidden="true">
                    {iconByKind[item.kind] ?? '梨'}
                  </span>
                  <div className="notification-copy">
                    <div className="notification-title-line">
                      <h3>{info.title}</h3>
                      {!item.read_at && (
                        <span className="notification-unread-dot" aria-label="Chưa đọc" />
                      )}
                    </div>
                    <p>{info.detail}</p>
                    <time dateTime={item.created_at}>
                      {new Date(item.created_at).toLocaleString('vi-VN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone: 'Asia/Ho_Chi_Minh',
                      })}
                    </time>
                    <div className="notification-actions">
                      <Link href={info.href}>Mở nội dung</Link>
                      {!item.read_at && (
                        <form action={markNotificationRead}>
                          <input type="hidden" name="notification_id" value={item.id} />
                          <input type="hidden" name="return_to" value={currentReturnTo} />
                          <SubmitButton className="button-subtle" pendingText="Đang cập nhật…">
                            Đánh dấu đã đọc
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {(hasCursor || olderHref) && (
          <div className="notification-pagination">
            {hasCursor && <Link href={newestHref}>← Thông báo mới nhất</Link>}
            {olderHref && <Link href={olderHref}>Xem thông báo cũ hơn →</Link>}
          </div>
        )}
      </section>
    </main>
  );
}
