import { authClient } from '../../lib/auth';
import { fallback, parseContent } from '../../lib/content-schema';
import { redirect } from 'next/navigation';
import { SubNav } from '../../components/sub-nav';
import Editor from './editor';

type MediaRow = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string };
export default async function Studio({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, admin] = await Promise.all([client.rpc('dx_session_active'), client.rpc('dx_is_admin')]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin.error || admin.data !== true) redirect('/account');

  const { data, error: readError } = await client.from('site_public_content').select('payload,revision').eq('id','home').maybeSingle();
  const saved = await client.rpc('dx_get_home_draft');
  const listed = await client.rpc('dx_list_media_assets', { p_limit: 200 });
  if (saved.error) {
    return (
      <main>
        <section className="panel">
          <p role="alert" className="dx-status-banner is-error">Không thể tải bản nháp an toàn. Vui lòng thử lại.</p>
        </section>
      </main>
    );
  }
  const savedRow = Array.isArray(saved.data) ? saved.data[0] : null;
  const savedPayload = savedRow ? parseContent(savedRow.payload, '') : null;
  const initial = data ? parseContent(data.payload, '') : fallback;
  if (readError || !initial || (data?.revision != null && !Number.isSafeInteger(data.revision))) {
    return (
      <main>
        <section className="panel">
          <p role="alert" className="dx-status-banner is-error">Không thể đọc phiên bản nội dung an toàn.</p>
        </section>
      </main>
    );
  }
  const mediaRows = (Array.isArray(listed.data) ? listed.data : []) as MediaRow[];
  const assets = mediaRows.map(row => ({ ...row, public_url: client.storage.from('dx-site-media').getPublicUrl(row.object_path).data.publicUrl }));
  const { status } = await searchParams;
  const messages: Record<string,string> = { published:'Đã xuất bản.', conflict:'Phiên bản đã thay đổi. Hãy đối chiếu bản nháp.', invalid:'Nội dung không hợp lệ.', failed:'Không thể xuất bản.' };
  const isOk = status === 'published';
  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[
          { href: '/account', label: 'Tài khoản' },
          { label: 'Đông Xuyên Studio' },
        ]}
        items={[
          { href: '/studio', label: 'Nội dung', active: true },
          { href: '/studio/media', label: 'Thư viện ảnh' },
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
        <div className="section-heading">
          <div>
            <p className="eyebrow"><span lang="zh-Hans">东川</span> · QUẢN TRỊ NỘI DUNG</p>
            <h1>Đông Xuyên Studio</h1>
            <p>Quản trị nội dung, hình ảnh và diện mạo mặc định của website.</p>
          </div>
          <span className="revision-tag">Phiên bản {data?.revision ?? 'chưa xuất bản'}</span>
        </div>
        {status && messages[status] && (
          <p role={isOk ? 'status' : 'alert'} className={`dx-status-banner ${isOk ? 'is-ok' : 'is-error'}`}>
            {messages[status]}
          </p>
        )}
        {listed.error && (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được thư viện ảnh. Các trường nội dung văn bản vẫn có thể chỉnh sửa.
          </p>
        )}
        <Editor initial={initial} revision={String(data?.revision ?? '')} savedDraft={savedPayload ?? undefined} savedDraftBaseRevision={savedRow?.base_revision == null ? '' : String(savedRow.base_revision)} assets={assets}/>
      </section>
    </main>
  );
}
