import { authClient } from '../../lib/auth';
import MapExplorer from '../../components/map-explorer';
import MapEventRsvp from '../../components/map-event-rsvp';
export const dynamic = 'force-dynamic';
type Place = { place_id:string;slug:string;title:string;summary:string;category:string;country_code:string;country_name:string;region:string;location_label:string;latitude:number;longitude:number;map_zoom:number;featured:boolean };
type Event = { event_id:string;place_id:string;place_slug:string;place_title:string;slug:string;title:string;summary:string;starts_at:string;ends_at:string;capacity:number|null;going_count:number;my_status:string|null };
export default async function MapPage({ searchParams }: { searchParams: Promise<{ q?:string; category?:string; country?:string; status?:string }> }) {
  const params=await searchParams; let places:Place[]=[]; let events:Event[]=[]; let checkins:any[]=[]; let userId:string|null=null;
  try {
    const client=await authClient();
    const [p,e,a]=await Promise.all([
      client.rpc('dx_map_places_list',{p_query:params.q?.trim()||null,p_category:params.category&&params.category!=='all'?params.category:null,p_country_code:params.country?.toUpperCase()||null,p_limit:200}),
      client.rpc('dx_map_events_list',{p_place_id:null,p_limit:30}),client.auth.getUser()
    ]);
    if(!p.error&&Array.isArray(p.data)) places=p.data as Place[];
    if(!e.error&&Array.isArray(e.data)) events=e.data as Event[];
    if(a.data.user?.email_confirmed_at){const session=await client.rpc('dx_session_active');if(!session.error&&session.data===true){userId=a.data.user.id;const history=await client.rpc('dx_map_my_checkins',{p_limit:10});if(!history.error&&Array.isArray(history.data))checkins=history.data;}}
  } catch { /* Public map gracefully degrades when backend configuration is absent. */ }
  const statusText:Record<string,string>={share_failed:'Không thể chia sẻ địa điểm. Hãy kiểm tra quyền truy cập cuộc trò chuyện.',invalid:'Thông tin chia sẻ không hợp lệ.'};
  return <main>
    <nav className="studio-nav"><a href="/">Đông Xuyên • 东川</a><a href="/community">Cộng đồng</a><a href="/games">Trò chơi</a><a href="/store">Cửa hàng</a><a href="/notifications">Thông báo</a><a href="/account">Tài khoản</a></nav>
    <section className="panel map-hero">{params.status&&statusText[params.status]&&<p role="status">{statusText[params.status]}</p>}<p className="eyebrow">东川 · EXPLORE THE WORLD</p><h1>Bản đồ Đông Xuyên</h1><p>Khám phá địa điểm văn hóa, thiên nhiên, ẩm thực và những cuộc gặp gỡ cộng đồng.</p><form action="/map" method="get" className="map-search"><input name="q" maxLength={80} defaultValue={params.q??''} placeholder="Tìm địa điểm, khu vực…" aria-label="Tìm địa điểm"/><button type="submit">Tìm kiếm</button></form></section>
    <section className="map-section"><div className="section-heading"><div><h2>Địa điểm khám phá</h2><p>{places.length} địa điểm đang được xuất bản.</p></div></div><MapExplorer places={places}/></section>
    {userId&&<section className="panel map-checkin-history"><h2>Lịch sử khám phá của bạn</h2>{checkins.length===0?<p className="muted">Bạn chưa check-in địa điểm nào.</p>:checkins.map((c:any)=><div className="map-event-admin-row" key={c.checkin_id}><div><strong><a href={`/map/${c.place_slug}`}>{c.place_title}</a></strong><small>{new Date(c.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</small></div><span>+{c.xp_awarded} XP · +{c.coins_awarded} Coin</span></div>)}</section>}
    <section className="panel map-events"><div className="section-heading"><div><h2>Sự kiện sắp diễn ra</h2><p>Đăng ký tham gia những hoạt động tại các địa điểm Đông Xuyên.</p></div></div>
      {events.length===0?<p className="muted">Chưa có sự kiện sắp diễn ra.</p>:<div className="map-event-grid">{events.map(event=><article className="map-event-card" key={event.event_id}><small>{event.place_title}</small><h3><a href={`/map/${event.place_slug}`}>{event.title}</a></h3><p>{event.summary}</p><div className="map-event-meta"><span>{new Date(event.starts_at).toLocaleString('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'})}</span><span>{event.going_count}{event.capacity?`/${event.capacity}`:''} người</span></div>{userId?<MapEventRsvp eventId={event.event_id} initialStatus={event.my_status}/>:<a href="/login">Đăng nhập để tham gia</a>}</article>)}</div>}
    </section>
    <footer>Đông Xuyên • 东川 — Địa điểm công khai do hệ thống quản lý.</footer>
  </main>;
}
