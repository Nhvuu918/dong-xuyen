import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { saveNotificationPreferences } from '../actions';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import NotificationSettingsToggle from '../../../components/notification-settings-toggle';

export const dynamic = 'force-dynamic';

type Preferences = {
  friend_activity: boolean;
  direct_messages: boolean;
  group_messages: boolean;
  group_invites: boolean;
  coin_transfers: boolean;
  store_updates: boolean;
  game_results: boolean;
  achievements: boolean;
  wall_activity: boolean;
  system_announcements: boolean;
};

const groups: {
  title: string;
  description: string;
  items: { key: keyof Preferences; label: string; help: string }[];
}[] = [
  {
    title: 'Cộng đồng & trò chuyện',
    description: 'Kiểm soát hoạt động kết nối và tin nhắn.',
    items: [
      {
        key: 'friend_activity',
        label: 'Lời mời và kết nối bạn bè',
        help: 'Khi có lời mời kết bạn hoặc lời mời được chấp nhận.',
      },
      {
        key: 'direct_messages',
        label: 'Tin nhắn riêng',
        help: 'Thông báo tin nhắn trong cuộc trò chuyện 1–1.',
      },
      {
        key: 'group_messages',
        label: 'Tin nhắn nhóm',
        help: 'Thông báo tin nhắn trong nhóm và phòng chung.',
      },
      {
        key: 'group_invites',
        label: 'Lời mời vào nhóm',
        help: 'Khi thành viên thêm bạn vào một nhóm trò chuyện.',
      },
      {
        key: 'wall_activity',
        label: 'Hoạt động trên tường nhà',
        help: 'Khi có bình luận hoặc cảm xúc mới trên bài viết của bạn.',
      },
    ],
  },
  {
    title: 'Ví, cửa hàng & trò chơi',
    description: 'Theo dõi biến động Coin và thành tích.',
    items: [
      {
        key: 'coin_transfers',
        label: 'Coin được chuyển đến',
        help: 'Khi bạn nhận Coin từ thành viên khác.',
      },
      {
        key: 'store_updates',
        label: 'Đơn hàng và vật phẩm',
        help: 'Khi mua hoặc được tặng vật phẩm số.',
      },
      {
        key: 'game_results',
        label: 'Kết quả trò chơi',
        help: 'Khi ván Cờ XO hoặc Cờ Caro kết thúc.',
      },
      {
        key: 'achievements',
        label: 'Huy hiệu và thành tích',
        help: 'Khi mở khóa thành tích mới.',
      },
    ],
  },
  {
    title: 'Thông báo hệ thống',
    description: 'Thông tin và thông báo chung từ đội ngũ Đông Xuyên.',
    items: [
      {
        key: 'system_announcements',
        label: 'Thông báo từ Đông Xuyên',
        help: 'Các thông báo hệ thống do quản trị viên gửi.',
      },
    ],
  },
];

export default async function NotificationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const result = await client.rpc('dx_notification_preferences_get');
  const defaults: Preferences = {
    friend_activity: true,
    direct_messages: true,
    group_messages: true,
    group_invites: true,
    coin_transfers: true,
    store_updates: true,
    game_results: true,
    achievements: true,
    wall_activity: true,
    system_announcements: true,
  };
  const preferences = {
    ...defaults,
    ...(result.data && typeof result.data === 'object' ? result.data : {}),
  } as Preferences;
  const { status } = await searchParams;

  return (
    <main>
      <SubNav
        label="Điều hướng cài đặt thông báo"
        breadcrumbs={[{ href: '/notifications', label: 'Thông báo' }, { label: 'Cài đặt thông báo' }]}
        items={[
          { href: '/notifications', label: '← Trung tâm thông báo' },
          { href: '/notifications/settings', label: 'Cài đặt thông báo', active: true },
          { href: '/community', label: 'Cộng đồng' },
          { href: '/account', label: 'Tài khoản' },
        ]}
      />
      <section className="notification-hero panel">
        <div>
          <p className="eyebrow">东川 · PERSONAL SETTINGS</p>
          <h1>Cài đặt thông báo</h1>
          <p>Chọn loại hoạt động bạn muốn nhận trong trung tâm thông báo.</p>
        </div>
        <div className="notification-count">
          <strong>梨</strong>
          <span>cá nhân hóa</span>
        </div>
      </section>
      {status === 'saved' && (
        <p role="status" className="dx-status-banner is-ok">
          Đã lưu tùy chọn thông báo.
        </p>
      )}
      {status === 'save_failed' && (
        <p role="alert" className="dx-status-banner is-error">
          Chưa thể lưu. Vui lòng thử lại.
        </p>
      )}
      {result.error && (
        <p role="alert" className="dx-status-banner is-error">
          Không tải được cài đặt. Vui lòng tải lại trang.
        </p>
      )}
      <form action={saveNotificationPreferences} className="panel notification-settings-form">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 8,
          }}
        >
          <span className="muted">Chọn nhanh toàn bộ danh mục:</span>
          <NotificationSettingsToggle disabled={Boolean(result.error)} />
        </div>
        {groups.map((group) => (
          <section className="notification-settings-group" key={group.title}>
            <div>
              <h2>{group.title}</h2>
              <p>{group.description}</p>
            </div>
            {group.items.map((item) => (
              <label className="notification-setting-row" key={item.key}>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.help}</small>
                </span>
                <input
                  type="checkbox"
                  name={item.key}
                  defaultChecked={preferences[item.key]}
                />
              </label>
            ))}
          </section>
        ))}
        <div className="notification-settings-actions">
          <Link href="/notifications">← Quay lại thông báo</Link>
          <SubmitButton disabled={Boolean(result.error)} pendingText="Đang lưu…">
            Lưu cài đặt
          </SubmitButton>
        </div>
      </form>
      <p className="notification-settings-note">
        Cài đặt tắt thông báo không xóa lịch sử đã nhận. Bạn vẫn có thể xem lại thông báo cũ. Cài
        đặt riêng của từng cuộc trò chuyện tiếp tục được áp dụng độc lập.
      </p>
    </main>
  );
}
