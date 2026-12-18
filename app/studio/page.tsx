import { authClient } from '../../lib/auth';
import { fallback, parseContent } from '../../lib/content-schema';
import { redirect } from 'next/navigation';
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
  if (saved.error) return <main><p role="alert">Không thể tải bản nháp an toàn. Vui lòng thử lại.</p></main>;
  const savedRow = Array.isArray(saved.data) ? saved.data[0] : null;
  const savedPayload = savedRow ? parseContent(savedRow.payload, '') : null;
  const initial = data ? parseContent(data.payload, '') : fallback;
  if (readError || !initial || (data?.revision != null && !Number.isSafeInteger(data.revision))) return <main><p role="alert">Không thể đọc phiên bản nội dung an toàn.</p></main>;
  const mediaRows = (Array.isArray(listed.data) ? listed.data : []) as MediaRow[];
  const assets = mediaRows.map(row => ({ ...row, public_url: client.storage.from('dx-site-media').getPublicUrl(row.object_path).data.publicUrl }));
  const { status } = await searchParams;
  const messages: Record<string,string> = { published:'Đã xuất bản.', conflict:'Phiên bản đã thay đổi. Hãy đối chiếu bản nháp.', invalid:'Nội dung không hợp lệ.', failed:'Không thể xuất bản.' };
  return <main>
    <nav className="studio-nav"><a href="/account">← Tài khoản</a><a href="/studio/map">Bản đồ & sự kiện</a><a href="/studio/media">Media Library</a><a href="/studio/community">Kiểm duyệt cộng đồng</a><a href="/studio/games">Quản lý trò chơi</a><a href="/studio/store">Quản lý cửa hàng</a><a href="/studio/notifications">Thông báo hệ thống</a><a href="/studio/members">Thành viên</a><a href="/studio/audit">Nhật ký quản trị</a></nav>
    <section className="panel"><div className="section-heading"><div><h1>Đông Xuyên Studio</h1><p>Quản trị nội dung, hình ảnh và diện mạo mặc định của website.</p></div><span className="revision-tag">Revision {data?.revision ?? 'chưa xuất bản'}</span></div>
      {status && messages[status] && <p role="status">{messages[status]}</p>}
      {listed.error && <p role="alert">Không tải được thư viện ảnh. Các trường nội dung văn bản vẫn có thể chỉnh sửa.</p>}
      <Editor initial={initial} revision={String(data?.revision ?? '')} savedDraft={savedPayload ?? undefined} savedDraftBaseRevision={savedRow?.base_revision == null ? '' : String(savedRow.base_revision)} assets={assets}/>
    </section>
  </main>;
}
