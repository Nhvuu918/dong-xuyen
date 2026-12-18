import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { moderateWallReport, reviewCommunityReport } from './actions';
type Params = Promise<{ status?: string }>;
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
  return <main>
    <nav className="studio-nav"><a href="/studio">← Đông Xuyên Studio</a><a href="/studio/members">Thành viên</a><a href="/studio/audit">Nhật ký</a><a href="/community">Cộng đồng</a></nav>
    <section className="panel">
      <p className="eyebrow">东川 · MODERATION</p>
      <h1>Kiểm duyệt cộng đồng</h1>
      <p>Xem xét báo cáo do thành viên gửi. Mọi thao tác được kiểm soát bởi quyền Admin.</p>
      {status === 'saved' && <p role="status">Đã cập nhật trạng thái báo cáo.</p>}
      {status === 'invalid' && <p role="alert">Thông tin báo cáo không hợp lệ.</p>}
      {status === 'failed' && <p role="alert">Không thể cập nhật báo cáo.</p>}
      <h2>Báo cáo trò chuyện & thành viên</h2>
      {reports.error ? <p role="alert">Không tải được danh sách báo cáo.</p> : <div className="moderation-list">
        {(reports.data ?? []).map((r: any) => <article className="moderation-card" key={r.id}>
          <div>
            <strong>{r.reason}</strong><small>{r.target_type} · {r.target_id}</small>
            <p>{r.details || 'Không có mô tả bổ sung.'}</p>
            <small>Trạng thái: {r.status} · {new Date(r.created_at).toLocaleString('vi-VN')}</small>
            {['open', 'reviewing'].includes(r.status) && ['user', 'message'].includes(r.target_type) && <p><a href={'/studio/members?report=' + r.id}>Xem thành viên bị báo cáo →</a></p>}
          </div>
          <form action={reviewCommunityReport}>
            <input type="hidden" name="report_id" value={r.id}/>
            <select name="status" defaultValue={r.status === 'open' ? 'reviewing' : r.status}><option value="reviewing">Đang xem xét</option><option value="resolved">Đã xử lý</option><option value="dismissed">Bỏ qua</option></select>
            <button type="submit">Lưu</button>
          </form>
        </article>)}
      </div>}
    </section>
    <section className="panel">
      <h2>Báo cáo Tường nhà</h2>
      {wallReports.error ? <p role="alert">Không tải được báo cáo tường nhà.</p> : !(wallReports.data ?? []).length ? <p className="muted">Chưa có báo cáo nội dung tường nhà.</p> : <div className="moderation-list">
        {(wallReports.data ?? []).map((r: any) => <article className="moderation-card" key={r.id}>
          <div>
            <strong>{r.reason} · {r.target_type === 'post' ? 'Bài viết tường nhà' : 'Bình luận tường nhà'}</strong>
            <small>{r.subject_name} ({r.subject_user_id})</small>
            <p>{r.excerpt || (r.has_media ? '[Bài viết có ảnh đính kèm]' : 'Không có nội dung.')}</p>
            {r.has_media && <small>Có ảnh đính kèm · </small>}
            {r.details && <p className="muted">Ghi chú: {r.details}</p>}
            <small>Trạng thái: {r.status}{r.action_taken === 'hide_content' ? ' (Đã ẩn nội dung)' : ''} · {new Date(r.created_at).toLocaleString('vi-VN')}</small>
            <p><a href={'/studio/members?q=' + r.subject_user_id}>Quản lý tài khoản thành viên →</a></p>
          </div>
          <form action={moderateWallReport}>
            <input type="hidden" name="report_id" value={r.id}/>
            <select name="decision" defaultValue={r.content_hidden ? 'dismissed' : 'hide_content'}>
              <option value="reviewing">Đang xem xét</option>
              <option value="hide_content">Ẩn nội dung vi phạm</option>
              <option value="dismissed">Bỏ qua</option>
            </select>
            <button type="submit">Áp dụng</button>
          </form>
        </article>)}
      </div>}
    </section>
  </main>;
}
