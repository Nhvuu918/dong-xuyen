import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { broadcastAnnouncement } from './actions';

export const dynamic = 'force-dynamic';

export default async function StudioNotifications({ searchParams }: { searchParams: Promise<{ status?: string; count?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const admin = await client.rpc('dx_is_admin');
  if (admin.error || admin.data !== true) redirect('/account');
  const params = await searchParams;
  const count = params.status === 'sent' && /^\d+$/.test(params.count ?? '') ? Number(params.count) : 0;
  return <main>
    <nav className="studio-nav"><a href="/studio">← Đông Xuyên Studio</a><a href="/studio/community">Kiểm duyệt cộng đồng</a><a href="/notifications">Trung tâm thông báo</a></nav>
    <section className="panel admin-announcement-panel">
      <p className="eyebrow">东川 · ADMIN BROADCAST</p><h1>Thông báo toàn hệ thống</h1>
      <p>Gửi thông báo đến các tài khoản đang hoạt động. Người dùng có thể tắt loại thông báo hệ thống trong cài đặt cá nhân.</p>
      {params.status === 'sent' && <p role="status">Yêu cầu phát thông báo đã được xử lý. Số người nhận chấp nhận: {count.toLocaleString('vi-VN')}.</p>}
      {params.status === 'invalid' && <p role="alert">Vui lòng kiểm tra tiêu đề, nội dung và mã chiến dịch.</p>}
      {params.status === 'failed' && <p role="alert">Không thể gửi thông báo. Hãy kiểm tra quyền quản trị và thử lại với cùng mã chiến dịch.</p>}
      <form action={broadcastAnnouncement} className="community-form">
        <label>Tiêu đề<input name="title" required minLength={2} maxLength={120} placeholder="Ví dụ: Lịch bảo trì Đông Xuyên"/></label>
        <label>Nội dung<textarea name="message" required minLength={2} maxLength={1200} rows={5} placeholder="Thông tin cần gửi đến thành viên..."/></label>
        <label>Mã chiến dịch<input name="campaign_key" required minLength={8} maxLength={100} pattern="[A-Za-z0-9._:-]{8,100}" placeholder="maintenance-2026-12-20"/><small>Dùng một mã duy nhất cho mỗi thông báo. Khi gửi lại do lỗi mạng, giữ nguyên mã để tránh tạo thông báo trùng.</small></label>
        <button type="submit">Gửi thông báo hệ thống</button>
      </form>
    </section>
  </main>;
}
