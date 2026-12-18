import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { isCommunityUuid } from '../../../lib/community-security';
import { moderate } from './actions';

type Member = {member_id:string, display_name:string, protected:boolean, locked:boolean, revision:number, reason:string|null};
type Params = {q?:string, after?:string, report?:string, locked?:string, status?:string};
const notices:Record<string,string> = {
  saved:'Đã cập nhật và ghi nhật ký.',
  stale:'Admin khác đã cập nhật tài khoản. Hãy kiểm tra trạng thái mới.',
  invalid:'Hãy chọn thao tác, nhập lý do và xác nhận.',
  failed:'Không thể cập nhật. Hãy kiểm tra lại tài khoản và báo cáo.'
};

export default async function Members({searchParams}:{searchParams:Promise<Params>}) {
  const client = await authClient();
  const admin = await client.rpc('dx_is_admin');
  if (admin.error || admin.data !== true) redirect('/account');
  const {q,after,report,locked,status} = await searchParams;
  if ((report !== undefined && !isCommunityUuid(report)) || (after && !isCommunityUuid(after)))
    redirect('/studio/members?status=invalid');
  const query = typeof q === 'string' ? q.trim().slice(0,60) : '';
  const {data,error} = await client.rpc('dx_admin_members',{
    p_query:query, p_after:after || null, p_report:report || null, p_locked:locked==='1'
  });
  const rows:Member[] = data ?? [];
  const next = new URLSearchParams({q:query,locked:locked==='1'?'1':'0',after:rows[24]?.member_id ?? ''});
  return <main>
    <nav className="studio-nav"><a href="/studio">← Studio</a><a href="/studio/community">Báo cáo</a><a href="/studio/audit">Nhật ký</a></nav>
    <section className="panel">
      <p className="eyebrow">东川 · QUẢN TRỊ</p><h1>Thành viên</h1>
      <p>Khóa hoặc thu hồi phiên sẽ yêu cầu đăng nhập lại. Nội dung và lịch sử giao dịch vẫn được giữ.</p>
      {status && Object.hasOwn(notices,status) && <p role="status">{notices[status]}</p>}
      {report ? <p>Báo cáo {report} · <a href="/studio/community">Quay lại xem nội dung</a></p> :
        <form className="studio-nav" action="/studio/members">
          <input name="q" aria-label="Tên hoặc mã thành viên" placeholder="Tên hoặc mã thành viên" maxLength={60} defaultValue={query}/>
          <label><input type="checkbox" name="locked" value="1" defaultChecked={locked==='1'}/> Chỉ hiện tài khoản bị khóa</label>
          <button>Tìm</button><a href="/studio/members">Xem tất cả</a>
        </form>}
      {error ? <p role="alert">Không tải được thành viên.</p> : !rows.length ?
        <p>{report?'Báo cáo đã đóng hoặc không xác định được thành viên.':'Không có thành viên phù hợp.'}</p> :
        <div className="moderation-list">{rows.slice(0,25).map(m=>
          <article className="moderation-card" key={m.member_id}>
            <div style={{overflowWrap:'anywhere',minWidth:0}}>
              <strong>{m.display_name}</strong><p>{m.protected?'Admin · Được bảo vệ':m.locked?'Đã khóa':'Chưa khóa'}</p>
              <small>{m.member_id}</small>{m.reason && <p>Lý do gần nhất · {m.reason}</p>}
            </div>
            {!m.protected && !(report && m.locked) && <details>
              <summary>Quản lý</summary>
              <form action={moderate} style={{display:'grid',gap:12}}>
                <input type="hidden" name="member" value={m.member_id}/>
                <input type="hidden" name="revision" value={m.revision}/>
                {report && <input type="hidden" name="report" value={report}/>}
                <select aria-label="Thao tác" name="decision" required defaultValue="">
                  <option value="" disabled>Chọn thao tác</option>
                  {m.locked ? <option value="unlock">Mở khóa</option> : <>
                    <option value="lock">{report?'Khóa và đóng báo cáo':'Khóa tài khoản'}</option>
                    {!report && <option value="revoke">Thu hồi mọi phiên</option>}
                  </>}
                </select>
                <textarea name="reason" aria-label="Lý do" required minLength={3} maxLength={300} placeholder="Lý do nội bộ"/>
                <label><input required type="checkbox" name="confirm" value="yes"/> Xác nhận với {m.display_name}</label>
                <button>Áp dụng</button>
              </form>
            </details>}
          </article>)}</div>}
      {rows.length>25 && !report && <a href={'/studio/members?'+next.toString()}>Trang sau →</a>}
    </section>
  </main>;
}
