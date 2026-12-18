import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';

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

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Thời điểm không hợp lệ' : new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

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
  if (result.error) return <main><nav className="studio-nav"><a href="/studio">← Đông Xuyên Studio</a></nav><section className="panel"><h1>Nhật ký quản trị</h1><p role="alert">Không thể tải nhật ký kiểm toán. Vui lòng thử lại.</p></section></main>;

  const rows = (Array.isArray(result.data) ? result.data : []) as AuditRow[];
  const hasMore = rows.length > 50;
  const visible = rows.slice(0, 50);
  const nextBefore = visible.at(-1)?.id;

  return <main>
    <nav className="studio-nav"><a href="/studio">← Đông Xuyên Studio</a><a href="/studio/notifications">Thông báo hệ thống</a><a href="/studio/store">Cửa hàng</a></nav>
    <section className="panel admin-audit-panel">
      <p className="eyebrow">东川 · ADMIN GOVERNANCE</p>
      <h1>Nhật ký quản trị</h1>
      <p className="muted">Lịch sử thao tác của cả hai Admin. Nhật ký chỉ ghi loại thao tác và định danh đối tượng, không lưu nội dung riêng tư của thành viên.</p>
      {!visible.length ? <div className="notification-empty"><span>✧</span><h2>Chưa có hoạt động quản trị</h2><p>Các thao tác được hỗ trợ sẽ xuất hiện tại đây sau khi Admin thực hiện.</p></div> : <div className="admin-audit-list">
        {visible.map((row) => <article className="admin-audit-row" key={row.id}>
          <div className="admin-audit-main"><strong>{row.action}</strong><span>{row.target_table} · {row.target_key}</span><small>{formatTime(row.created_at)}</small></div>
          <div className="admin-audit-meta"><span>Admin {row.actor_slot}</span><small>#{row.id}</small></div>
        </article>)}
      </div>}
      <div className="admin-audit-pagination">
        {before ? <a href="/studio/audit">← Mới hơn</a> : <span />}
        {hasMore && nextBefore ? <a href={`/studio/audit?before=${nextBefore}`}>Cũ hơn →</a> : <span />}
      </div>
    </section>
  </main>;
}
