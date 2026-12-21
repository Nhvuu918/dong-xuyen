import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../navigation';
import { SubmitButton } from '../../../components/submit-button';
import { moderateWallReport, reviewCommunityReport } from './actions';

import { ReportCard } from './report';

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

export default async function StudioCommunity() {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const [reports, wallReports] = await Promise.all([
    client.rpc('dx_admin_list_community_reports', { p_limit: 100 }),
    client.rpc('dx_admin_list_wall_reports', { p_limit: 100 }),
  ]);
  return (
    <main>
      <SubNav current="community" />
      <section className="panel">
        <p className="eyebrow">
          <span lang="zh-Hans">东川</span> · KIỂM DUYỆT CỘNG ĐỒNG
        </p>
        <h1>Kiểm duyệt cộng đồng</h1>
        <h2>Báo cáo trò chuyện & thành viên</h2>
        {reports.error ? (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được danh sách báo cáo.
          </p>
        ) : !(reports.data ?? []).length ? (
          <p className="muted">Chưa có báo cáo trò chuyện hoặc thành viên.</p>
        ) : (
          <div className="moderation-list">
            {(reports.data ?? []).map((r: any) => (
              <ReportCard
                key={r.id}
                id={r.id}
                initial={r.status}
                action={reviewCommunityReport}
                member={['user', 'message'].includes(r.target_type) ? r.target_id : undefined}
              >
                <strong>{REASON_LABELS[r.reason] ?? r.reason}</strong>
                <small>
                  {TARGET_TYPE_LABELS[r.target_type] ?? r.target_type} · {r.target_id}
                </small>
                <p>{r.details || 'Không có mô tả bổ sung.'}</p>
                <small>{formatDateTime(r.created_at)}</small>
              </ReportCard>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2>Báo cáo Tường nhà</h2>
        {wallReports.error ? (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được báo cáo tường nhà.
          </p>
        ) : !(wallReports.data ?? []).length ? (
          <p className="muted">Chưa có báo cáo nội dung tường nhà.</p>
        ) : (
          <div className="moderation-list">
            {(wallReports.data ?? []).map((r: any) => (
              <ReportCard
                key={r.id}
                id={r.id}
                initial={r.status}
                wall
                member={r.subject_user_id}
                contentHidden={r.content_hidden || r.action_taken === 'hide_content'}
                action={moderateWallReport}
                confirm={<SubmitButton pendingText="Đang ẩn…">Xác nhận ẩn</SubmitButton>}
              >
                <strong>
                  {REASON_LABELS[r.reason] ?? r.reason} ·{' '}
                  {r.target_type === 'post' ? 'Bài viết tường nhà' : 'Bình luận tường nhà'}
                </strong>
                <small>
                  {r.subject_name} ({r.subject_user_id})
                </small>
                <p>{r.excerpt || (r.has_media ? '[Bài viết có ảnh đính kèm]' : 'Không có nội dung.')}</p>
                {r.has_media && <small>Có ảnh đính kèm</small>}
                {r.details && <p className="muted">Ghi chú: {r.details}</p>}
                <small>{formatDateTime(r.created_at)}</small>
              </ReportCard>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
