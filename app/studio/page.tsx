import { authClient } from '../../lib/auth';
import { fallback, parseContent } from '../../lib/content-schema';
import { redirect } from 'next/navigation';
import { SubNav } from './navigation';
import {SubmitButton} from '../../components/submit-button';
import {MemberDesk} from './members/desk';
import Link from 'next/link';
import Editor from './editor';

type MediaRow = { id: string; object_path: string; original_name: string; content_type: string; byte_size: number; alt_text: string; kind: string };
export default async function Studio({ searchParams }: { searchParams: Promise<{ status?: string; view?:string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, admin] = await Promise.all([client.rpc('dx_session_active'), client.rpc('dx_is_admin')]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (admin.error || admin.data !== true) redirect('/account');

  const {status,view}=await searchParams;
  if(view!=='content'){
    const [stats,page]=await Promise.all([
      client.rpc('dx_admin_lifecycle_overview'),
      client.rpc('dx_admin_members',{p_query:'',p_after:null,p_locked:false,p_report:null})
    ]);
    return <main className="studio-home">
      <header className="studio-title"><div>
        <span className="eyebrow">东川 · STUDIO</span><h1>Tổng quan</h1>
      </div><Link href="/studio/audit">Nhật ký quản trị ↗</Link></header>
      <MemberDesk initial={page.error?null:page.data} overview={stats.error?null:stats.data}
        searchButton={<SubmitButton>Tìm</SubmitButton>}/>
      <section className="studio-links" aria-label="Công cụ quản trị">
        <div><h2>Nội dung</h2><Link href="/studio?view=content">Biên tập trang chủ</Link>
          <Link href="/studio/media">Thư viện ảnh</Link><Link href="/studio/map">Bản đồ &amp; sự kiện</Link></div>
        <div><h2>Cộng đồng</h2><Link href="/studio/community">Kiểm duyệt báo cáo</Link>
          <Link href="/studio/notifications">Thông báo hệ thống</Link><Link href="/studio/games">Trò chơi</Link></div>
        <div><h2>Thương Phố</h2><Link href="/studio/store#nguoi-ban">Người bán</Link>
          <Link href="/studio/store#san-pham">Duyệt sản phẩm</Link><Link href="/studio/store#uu-dai">Khuyến mãi</Link></div>
      </section>
    </main>
  }
  const [published,saved,listed]=await Promise.all([
    client.from('site_public_content').select('payload,revision').eq('id','home').maybeSingle(),
    client.rpc('dx_get_home_draft'),client.rpc('dx_list_media_assets', {p_limit:200})
  ]);
  const {data,error:readError}=published;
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

  const messages: Record<string,string> = { published:'Đã xuất bản.', conflict:'Phiên bản đã thay đổi. Hãy đối chiếu bản nháp.', invalid:'Nội dung không hợp lệ.', failed:'Không thể xuất bản.' };
  const isOk = status === 'published';
  return (
    <main>
      <SubNav current="content" />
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
