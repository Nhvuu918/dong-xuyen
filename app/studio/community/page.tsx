import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { moderateWallReport, reviewCommunityReport } from './actions';

type Params = Promise<{ status?: string }>;

const REPORT_STATUS_LABELS: Record<string, string> = {
  open: 'Chờ xử lý',
  reviewing: 'Đang xem xét',
  resolved: 'Đã xử lý',
  dismissed: 'Đã bỏ qua',
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  user: 'Thành viên',
  message: 'Tin nhắn',
  conversation: 'Cuộc trò chuyện',
  post: 'Bài viết tường nhà',
  comment: 'Bình luận tường nhà',
};

const REASON_LABELS: Record<string, string> = {
  spam: 'Tin rác / quảng cáo',
  harassment: 'Quấy rối',
  abuse: 'Lạm dụng',
  inappropriate: 'Nội dung không phù hợp',
  other: 'Khác',
};

function formatDateTime(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? 'Không rõ thời gian'
    : parsed.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export default async function StudioCommunity({ searchParams }: { searchParams: Params }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const [reports, wallReports] = await Promise.all([
    client.rpc('dx_admin_list_community_reports', { p_limit: 100 }),
    client.rpc('dx_admin_list_wall_reports', { p_limit: 100 }),
  ]);
  const { status } = await searchParams;
  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Kiểm duyệt cộng đồng' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh' },
          { href: '/studio/map', label: 'Bản đồ & sự kiện' },
          { href: '/studio/community', label: 'Kiểm duyệt', active: true },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi' },
          { href: '/studio/store', label: 'Cửa hàng' },
          { href: '/studio/notifications', label: 'Thông báo' },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · KIỂM DUYỆT CỘNG ĐỒNG</p>
        <h1>Kiểm duyệt cộng đồng</h1>
        <p>Xem xét báo cáo do thành viên gửi. Mọi thao tác được kiểm soát bởi quyền Admin.</p>
        {status === 'saved' && (
          <p role="status" className="dx-status-banner is-ok">Đã cập nhật trạng thái báo cáo.</p>
        )}
        {status === 'invalid' && (
          <p role="alert" className="dx-status-banner is-error">Thông tin báo cáo không hợp lệ.</p>
        )}
        {status === 'failed' && (
          <p role="alert" className="dx-status-banner is-error">Không thể cập nhật báo cáo.</p>
        )}
        <h2>Báo cáo trò chuyện & thành viên</h2>
        {reports.error ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được danh sách báo cáo.</p>
        ) : !(reports.data ?? []).length ? (
          <p className="muted">Chưa có báo cáo trò chuyện hoặc thành viên.</p>
        ) : (
          <div className="moderation-list">
            {(reports.data ?? []).map((r: any) => (
              <article className="moderation-card" key={r.id}>
                <div>
                  <strong>{REASON_LABELS[r.reason] ?? r.reason}</strong>
                  <small>{TARGET_TYPE_LABELS[r.target_type] ?? r.target_type} · {r.target_id}</small>
                  <p>{r.details || 'Không có mô tả bổ sung.'}</p>
                  <small>Trạng thái: {REPORT_STATUS_LABELS[r.status] ?? r.status} · {formatDateTime(r.created_at)}</small>
                  {['open', 'reviewing'].includes(r.status) && ['user', 'message'].includes(r.target_type) && (
                    <p><a href={'/studio/members?report=' + r.id}>Xem thành viên bị báo cáo →</a></p>
                  )}
                </div>
                <form action={reviewCommunityReport}>
                  <input type="hidden" name="report_id" value={r.id} />
                  <select
                    aria-label="Trạng thái xử lý báo cáo"
                    name="status"
                    defaultValue={r.status === 'open' ? 'reviewing' : r.status}
                  >
                    <option value="reviewing">Đang xem xét</option>
                    <option value="resolved">Đã xử lý</option>
                    <option value="dismissed">Bỏ qua</option>
                  </select>
                  <SubmitButton pendingText="Đang lưu…">Lưu</SubmitButton>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2>Báo cáo Tường nhà</h2>
        {wallReports.error ? (
          <p role="alert" className="dx-status-banner is-error">Không tải được báo cáo tường nhà.</p>
        ) : !(wallReports.data ?? []).length ? (
          <p className="muted">Chưa có báo cáo nội dung tường nhà.</p>
        ) : (
          <div className="moderation-list">
            {(wallReports.data ?? []).map((r: any) => (
              <article className="moderation-card" key={r.id}>
                <div>
                  <strong>{REASON_LABELS[r.reason] ?? r.reason} · {r.target_type === 'post' ? 'Bài viết tường nhà' : 'Bình luận tường nhà'}</strong>
                  <small>{r.subject_name} ({r.subject_user_id})</small>
                  <p>{r.excerpt || (r.has_media ? '[Bài viết có ảnh đính kèm]' : 'Không có nội dung.')}</p>
                  {r.has_media && <small>Có ảnh đính kèm</small>}
                  {r.details && <p className="muted">Ghi chú: {r.details}</p>}
                  <small>
                    Trạng thái: {REPORT_STATUS_LABELS[r.status] ?? r.status}
                    {r.action_taken === 'hide_content' ? ' (Đã ẩn nội dung)' : ''} · {formatDateTime(r.created_at)}
                  </small>
                  <p><a href={'/studio/members?q=' + r.subject_user_id}>Quản lý tài khoản thành viên →</a></p>
                </div>
                <form action={moderateWallReport}>
                  <input type="hidden" name="report_id" value={r.id} />
                  <select
                    aria-label="Quyết định xử lý báo cáo tường nhà"
                    name="decision"
                    defaultValue={r.content_hidden ? 'dismissed' : 'hide_content'}
                  >
                    <option value="reviewing">Đang xem xét</option>
                    <option value="hide_content">Ẩn nội dung vi phạm</option>
                    <option value="dismissed">Bỏ qua</option>
                  </select>
                  <details className="dx-inline-confirm">
                    <summary className="button-subtle">Áp dụng</summary>
                    <p>Xác nhận thực hiện quyết định đã chọn? Thao tác ẩn nội dung sẽ được ghi vào nhật ký quản trị.</p>
                    <div className="dx-inline-confirm-actions">
                      <SubmitButton pendingText="Đang áp dụng…">Xác nhận áp dụng</SubmitButton>
                    </div>
                  </details>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
