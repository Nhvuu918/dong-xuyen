import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import MediaLibrary from './library';
import { archiveMedia } from './actions';

type Row = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string; created_at: string };
export default async function MediaPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, { data: admin, error: adminError }] = await Promise.all([
    client.rpc('dx_session_active'),
    client.rpc('dx_is_admin'),
  ]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (adminError || admin !== true) redirect('/account');
  const { data, error: listError } = await client.rpc('dx_list_media_assets', { p_limit: 200 });
  const rows = (Array.isArray(data) ? data : []) as Row[];
  const assets = rows.map(row => ({ ...row, public_url: client.storage.from('dx-site-media').getPublicUrl(row.object_path).data.publicUrl }));
  const { status } = await searchParams;
  const messages: Record<string,string> = {
    archived:'Tài nguyên đã được lưu trữ.',
    archive_failed:'Không thể lưu trữ tài nguyên. Có thể ảnh vẫn đang được sử dụng.',
    not_found:'Không tìm thấy tài nguyên hoặc ảnh đã được lưu trữ.',
    invalid:'Mã tài nguyên không hợp lệ.',
  };
  const isOk = status === 'archived';
  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Thư viện ảnh' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh', active: true },
          { href: '/studio/map', label: 'Bản đồ & sự kiện' },
          { href: '/studio/community', label: 'Kiểm duyệt' },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi' },
          { href: '/studio/store', label: 'Cửa hàng' },
          { href: '/studio/notifications', label: 'Thông báo' },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · THƯ VIỆN ẢNH</p>
        <h1>Thư viện ảnh</h1>
        <p>Quản lý logo, avatar thương hiệu, ảnh bìa, hình nền và ảnh minh họa. Chỉ JPEG, PNG và WebP; tối đa 8 MB mỗi ảnh.</p>
        {status && messages[status] && (
          <p role={isOk ? 'status' : 'alert'} className={`dx-status-banner ${isOk ? 'is-ok' : 'is-error'}`}>
            {messages[status]}
          </p>
        )}
        {listError ? (
          <p role="alert" className="dx-status-banner is-error">Không thể tải thư viện ảnh.</p>
        ) : (
          <MediaLibrary initial={assets} />
        )}
      </section>
      <section className="panel">
        <h2>Lưu trữ tài nguyên không còn sử dụng</h2>
        <p>Ảnh đang được dùng trong nội dung đã xuất bản hoặc bản nháp sẽ bị database từ chối lưu trữ.</p>
        {!assets.length ? (
          <p className="muted">Chưa có tài nguyên nào để lưu trữ.</p>
        ) : (
          assets.map(asset => (
            <form action={archiveMedia} className="media-archive-row" key={asset.id}>
              <input type="hidden" name="id" value={asset.id} />
              <span>{asset.original_name}</span>
              <details className="dx-inline-confirm">
                <summary className="button-subtle">Lưu trữ</summary>
                <p>Xác nhận lưu trữ tài nguyên {asset.original_name}?</p>
                <div className="dx-inline-confirm-actions">
                  <SubmitButton pendingText="Đang lưu trữ…">Xác nhận lưu trữ</SubmitButton>
                </div>
              </details>
            </form>
          ))
        )}
      </section>
    </main>
  );
}
