import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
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
  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Thông báo hệ thống' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh' },
          { href: '/studio/map', label: 'Bản đồ & sự kiện' },
          { href: '/studio/community', label: 'Kiểm duyệt' },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi' },
          { href: '/studio/store', label: 'Cửa hàng' },
          { href: '/studio/notifications', label: 'Thông báo', active: true },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel admin-announcement-panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · THÔNG BÁO HỆ THỐNG</p>
        <h1>Thông báo toàn hệ thống</h1>
        <p>Gửi thông báo đến các tài khoản đang hoạt động. Người dùng có thể tắt loại thông báo hệ thống trong cài đặt cá nhân.</p>
        {params.status === 'sent' && (
          <p role="status" className="dx-status-banner is-ok">
            Yêu cầu phát thông báo đã được xử lý. Số người nhận chấp nhận: {count.toLocaleString('vi-VN')}.
          </p>
        )}
        {params.status === 'invalid' && (
          <p role="alert" className="dx-status-banner is-error">
            Vui lòng kiểm tra tiêu đề, nội dung và mã chiến dịch.
          </p>
        )}
        {params.status === 'failed' && (
          <p role="alert" className="dx-status-banner is-error">
            Không thể gửi thông báo. Hãy kiểm tra quyền quản trị và thử lại với cùng mã chiến dịch.
          </p>
        )}
        <form action={broadcastAnnouncement} className="community-form">
          <label>
            Tiêu đề
            <input name="title" required minLength={2} maxLength={120} placeholder="Ví dụ: Lịch bảo trì Đông Xuyên" />
          </label>
          <label>
            Nội dung
            <textarea name="message" required minLength={2} maxLength={1200} rows={5} placeholder="Thông tin cần gửi đến thành viên..." />
          </label>
          <label>
            Mã chiến dịch
            <input name="campaign_key" required minLength={8} maxLength={100} pattern="[A-Za-z0-9._:-]{8,100}" placeholder="maintenance-2026-12-20" />
            <small>Dùng một mã duy nhất cho mỗi thông báo. Khi gửi lại do lỗi mạng, giữ nguyên mã để tránh tạo thông báo trùng.</small>
          </label>
          <details className="dx-inline-confirm">
            <summary className="button-subtle">Gửi thông báo hệ thống</summary>
            <p>Thông báo sẽ được phát tới tất cả thành viên đang bật nhận thông báo hệ thống. Hành động này không thể thu hồi sau khi gửi.</p>
            <div className="dx-inline-confirm-actions">
              <SubmitButton pendingText="Đang gửi…">Xác nhận gửi thông báo</SubmitButton>
            </div>
          </details>
        </form>
      </section>
    </main>
  );
}
