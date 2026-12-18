import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { SubNav } from '../../../components/sub-nav';

export const dynamic = 'force-dynamic';

type AuditRow = {
  id: number;
  actor_user_id: string;
  actor_slot: number;
  action: string;
  target_table: string;
  target_key: string;
  transaction_id: number;
  created_at: string;
};

const ACTION_LABELS: Record<string, string> = {
  'member.lock': 'Khóa tài khoản thành viên',
  'member.unlock': 'Mở khóa tài khoản thành viên',
  'member.revoke': 'Thu hồi phiên đăng nhập thành viên',
  'wall.post.hide': 'Ẩn bài viết trên tường nhà',
  'wall.comment.hide': 'Ẩn bình luận trên tường nhà',
  'wall.report.reviewing': 'Đánh dấu đang xem xét báo cáo tường nhà',
  'wall.report.dismissed': 'Bỏ qua báo cáo tường nhà',
};

const TABLE_LABELS: Record<string, string> = {
  member_controls: 'Kiểm soát thành viên',
  wall_reports: 'Báo cáo tường nhà',
  'public.site_public_content': 'Nội dung trang chủ',
  'public.site_media_assets': 'Thư viện ảnh',
  'public.dx_game_catalog': 'Danh mục trò chơi',
  'public.dx_game_quests': 'Nhiệm vụ trò chơi',
  'public.dx_game_achievements': 'Thành tựu trò chơi',
  'public.dx_map_places': 'Địa điểm bản đồ',
  'public.dx_map_events': 'Sự kiện bản đồ',
  'public.dx_store_products': 'Sản phẩm cửa hàng',
  'public.dx_store_promotions': 'Khuyến mãi cửa hàng',
  'public.dx_store_seller_profiles': 'Hồ sơ người bán',
  'public.dx_community_reports': 'Báo cáo cộng đồng',
  'dx_private.dx_notification_campaigns': 'Chiến dịch thông báo',
};

const OP_LABELS: Record<string, string> = {
  insert: 'Tạo mới',
  update: 'Cập nhật',
  delete: 'Xóa',
};

function formatAction(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const [tablePart, opPart] = action.split(':');
  if (tablePart && opPart) {
    const tableLabel = TABLE_LABELS[tablePart] ?? tablePart;
    const opLabel = OP_LABELS[opPart] ?? opPart;
    return `${opLabel} · ${tableLabel}`;
  }
  return action;
}

function formatTable(table: string): string {
  return TABLE_LABELS[table] ?? table;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Thời điểm không hợp lệ' : new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

const studioNavItems = [
  { href: '/studio', label: 'Nội dung' },
  { href: '/studio/media', label: 'Thư viện ảnh' },
  { href: '/studio/map', label: 'Bản đồ & sự kiện' },
  { href: '/studio/community', label: 'Kiểm duyệt' },
  { href: '/studio/members', label: 'Thành viên' },
  { href: '/studio/games', label: 'Trò chơi' },
  { href: '/studio/store', label: 'Cửa hàng' },
  { href: '/studio/notifications', label: 'Thông báo' },
  { href: '/studio/audit', label: 'Nhật ký', active: true },
];

export default async function StudioAudit({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, admin] = await Promise.all([client.rpc('dx_session_active'), client.rpc('dx_is_admin')]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin.error || admin.data !== true) redirect('/account');

  const params = await searchParams;
  const before = params.before && /^\d{1,18}$/.test(params.before) ? Number(params.before) : null;
  const result = await client.rpc('dx_admin_audit_list', { p_before_id: before, p_limit: 51 });
  if (result.error) {
    return (
      <main>
        <SubNav
          label="Điều hướng Đông Xuyên Studio"
          breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Nhật ký quản trị' }]}
          items={studioNavItems}
        />
        <section className="panel">
          <h1>Nhật ký quản trị</h1>
          <p role="alert" className="dx-status-banner is-error">Không thể tải nhật ký kiểm toán. Vui lòng thử lại.</p>
        </section>
      </main>
    );
  }

  const rows = (Array.isArray(result.data) ? result.data : []) as AuditRow[];
  const hasMore = rows.length > 50;
  const visible = rows.slice(0, 50);
  const nextBefore = visible.at(-1)?.id;

  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Nhật ký quản trị' }]}
        items={studioNavItems}
      />
      <section className="panel admin-audit-panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · NHẬT KÝ QUẢN TRỊ</p>
        <h1>Nhật ký quản trị</h1>
        <p className="muted">Lịch sử thao tác của cả hai Admin. Nhật ký chỉ ghi loại thao tác và định danh đối tượng, không lưu nội dung riêng tư của thành viên.</p>
        {!visible.length ? (
          <div className="notification-empty">
            <span aria-hidden="true">✧</span>
            <h2>Chưa có hoạt động quản trị</h2>
            <p>Các thao tác được hỗ trợ sẽ xuất hiện tại đây sau khi Admin thực hiện.</p>
          </div>
        ) : (
          <div className="admin-audit-list">
            {visible.map((row) => (
              <article className="admin-audit-row" key={row.id}>
                <div className="admin-audit-main">
                  <strong>{formatAction(row.action)}</strong>
                  <span>{formatTable(row.target_table)} · {row.target_key}</span>
                  <small>{formatTime(row.created_at)}</small>
                </div>
                <div className="admin-audit-meta">
                  <span>Quản trị viên {row.actor_slot}</span>
                  <small>#{row.id}</small>
                </div>
              </article>
            ))}
          </div>
        )}
        <div className="admin-audit-pagination">
          {before ? <a href="/studio/audit">← Mới hơn</a> : <span />}
          {hasMore && nextBefore ? <a href={`/studio/audit?before=${nextBefore}`}>Cũ hơn →</a> : <span />}
        </div>
      </section>
    </main>
  );
}
