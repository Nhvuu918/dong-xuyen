import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import { saveMapEvent, saveMapPlace } from '../../map/actions';

export const dynamic = 'force-dynamic';

type Place = {
  place_id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  country_code: string;
  country_name: string;
  region: string;
  location_label: string;
  latitude: number;
  longitude: number;
  map_zoom: number;
  checkin_radius_m: number;
  featured: boolean;
  status: string;
};

const PLACE_STATUS_LABELS: Record<string, string> = {
  draft: 'Bản nháp',
  published: 'Đã xuất bản',
  archived: 'Đã lưu trữ',
  cancelled: 'Đã hủy',
};

const OK_STATUSES = new Set(['saved', 'event_saved']);

function toVietnamDatetimeLocal(value: unknown): string {
  if (typeof value !== 'string' && !(value instanceof Date)) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Date(parsed.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export default async function StudioMapPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const [session, { data: admin, error: adminError }] = await Promise.all([
    client.rpc('dx_session_active'),
    client.rpc('dx_is_admin'),
  ]);
  if (session.error || session.data !== true) redirect('/login?status=session');
  if (adminError || admin !== true) redirect('/account');

  const [placesResult, eventsResult] = await Promise.all([
    client.rpc('dx_map_admin_places_list'),
    client.rpc('dx_map_admin_events_list'),
  ]);
  const places = (placesResult.data ?? []) as Place[];
  const events = eventsResult.data ?? [];
  const { status } = await searchParams;
  const messages: Record<string, string> = {
    saved: 'Đã lưu địa điểm.',
    save_failed: 'Không thể lưu địa điểm. Kiểm tra slug có bị trùng không.',
    event_saved: 'Đã lưu sự kiện.',
    capacity_low: 'Sức chứa không được thấp hơn số người đã đăng ký.',
    event_failed: 'Không thể lưu sự kiện.',
    invalid: 'Dữ liệu không hợp lệ.',
  };
  const isOk = Boolean(status && OK_STATUSES.has(status));

  return (
    <main>
      <SubNav
        label="Điều hướng Đông Xuyên Studio"
        breadcrumbs={[{ href: '/studio', label: 'Studio' }, { label: 'Bản đồ & sự kiện' }]}
        items={[
          { href: '/studio', label: 'Nội dung' },
          { href: '/studio/media', label: 'Thư viện ảnh' },
          { href: '/studio/map', label: 'Bản đồ & sự kiện', active: true },
          { href: '/studio/community', label: 'Kiểm duyệt' },
          { href: '/studio/members', label: 'Thành viên' },
          { href: '/studio/games', label: 'Trò chơi' },
          { href: '/studio/store', label: 'Cửa hàng' },
          { href: '/studio/notifications', label: 'Thông báo' },
          { href: '/studio/audit', label: 'Nhật ký' },
        ]}
      />
      <section className="panel">
        <p className="eyebrow"><span lang="zh-Hans">东川</span> · BẢN ĐỒ &amp; SỰ KIỆN</p>
        <h1>Quản lý bản đồ &amp; sự kiện</h1>
        <p>Hai Admin có quyền ngang nhau. Chỉ địa điểm và sự kiện được xuất bản mới hiển thị công khai.</p>
        {status && messages[status] && (
          <p role={isOk ? 'status' : 'alert'} className={`dx-status-banner ${isOk ? 'is-ok' : 'is-error'}`}>
            {messages[status]}
          </p>
        )}
        {(placesResult.error || eventsResult.error) && (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được dữ liệu quản trị bản đồ.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Thêm địa điểm</h2>
        <form action={saveMapPlace} className="map-admin-form">
          <label>Slug<input name="slug" required minLength={3} maxLength={90} pattern="[a-z0-9-]{3,90}" placeholder="ho-guom" /></label>
          <label>Tên địa điểm<input name="title" required minLength={2} maxLength={100} /></label>
          <label>Mô tả ngắn<input name="summary" maxLength={300} /></label>
          <label>
            Danh mục
            <select name="category">
              <option value="culture">Văn hóa</option>
              <option value="nature">Thiên nhiên</option>
              <option value="food">Ẩm thực</option>
              <option value="community">Cộng đồng</option>
              <option value="event_space">Không gian sự kiện</option>
              <option value="other">Khác</option>
            </select>
          </label>
          <label>Mã quốc gia<input name="country_code" required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" defaultValue="VN" /></label>
          <label>Tên quốc gia<input name="country_name" required minLength={2} maxLength={80} defaultValue="Việt Nam" /></label>
          <label>Tỉnh/thành/khu vực<input name="region" maxLength={100} /></label>
          <label>Địa chỉ hiển thị<input name="location_label" required minLength={2} maxLength={180} /></label>
          <label>Vĩ độ<input name="latitude" type="number" step="any" min="-90" max="90" required /></label>
          <label>Kinh độ<input name="longitude" type="number" step="any" min="-180" max="180" required /></label>
          <label>Zoom bản đồ<input name="map_zoom" type="number" min="3" max="19" defaultValue="15" required /></label>
          <label>Bán kính check-in (m)<input name="checkin_radius_m" type="number" min="50" max="1000" defaultValue="300" required /></label>
          <label>Chi tiết<textarea name="description" maxLength={3000} /></label>
          <label>Nổi bật<select name="featured"><option value="false">Không</option><option value="true">Có</option></select></label>
          <label>Trạng thái<select name="status"><option value="draft">Bản nháp</option><option value="published">Xuất bản</option></select></label>
          <SubmitButton pendingText="Đang tạo…">Tạo địa điểm</SubmitButton>
        </form>
      </section>
      <section className="panel">
        <h2>Địa điểm đang quản lý</h2>
        {places.map((p) => (
          <form action={saveMapPlace} className="map-admin-edit" key={p.place_id}>
            <input type="hidden" name="place_id" value={p.place_id} />
            <div className="section-heading">
              <div>
                <h3>{p.title}</h3>
                <small>{p.slug} · {PLACE_STATUS_LABELS[p.status] ?? p.status}</small>
              </div>
              <a href={`/map/${p.slug}`}>Xem ↗</a>
            </div>
            <div className="map-admin-form">
              <label>Slug<input name="slug" defaultValue={p.slug} required minLength={3} maxLength={90} pattern="[a-z0-9-]{3,90}" /></label>
              <label>Tên<input name="title" defaultValue={p.title} required minLength={2} maxLength={100} /></label>
              <label>Mô tả ngắn<input name="summary" defaultValue={p.summary} maxLength={300} /></label>
              <label>
                Danh mục
                <select name="category" defaultValue={p.category}>
                  <option value="culture">Văn hóa</option>
                  <option value="nature">Thiên nhiên</option>
                  <option value="food">Ẩm thực</option>
                  <option value="community">Cộng đồng</option>
                  <option value="event_space">Không gian sự kiện</option>
                  <option value="other">Khác</option>
                </select>
              </label>
              <label>Mã quốc gia<input name="country_code" defaultValue={p.country_code} required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" /></label>
              <label>Quốc gia<input name="country_name" defaultValue={p.country_name} required minLength={2} maxLength={80} /></label>
              <label>Khu vực<input name="region" defaultValue={p.region} maxLength={100} /></label>
              <label>Địa chỉ<input name="location_label" defaultValue={p.location_label} required minLength={2} maxLength={180} /></label>
              <label>Vĩ độ<input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={p.latitude} required /></label>
              <label>Kinh độ<input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={p.longitude} required /></label>
              <label>Zoom<input name="map_zoom" type="number" min="3" max="19" defaultValue={p.map_zoom} required /></label>
              <label>Bán kính check-in<input name="checkin_radius_m" type="number" min="50" max="1000" defaultValue={p.checkin_radius_m} required /></label>
              <label>Chi tiết<textarea name="description" defaultValue={p.description} maxLength={3000} /></label>
              <label>Nổi bật<select name="featured" defaultValue={String(p.featured)}><option value="false">Không</option><option value="true">Có</option></select></label>
              <label>
                Trạng thái
                <select name="status" defaultValue={p.status}>
                  <option value="draft">Bản nháp</option>
                  <option value="published">Xuất bản</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </label>
            </div>
            <SubmitButton pendingText="Đang lưu…">Lưu thay đổi</SubmitButton>
          </form>
        ))}
        {places.length === 0 && <p className="muted">Chưa có địa điểm. Hãy thêm địa điểm đầu tiên.</p>}
      </section>
      <section className="panel">
        <h2>Tạo sự kiện</h2>
        {places.filter((p) => p.status === 'published').length === 0 ? (
          <p className="muted">Cần có ít nhất một địa điểm đã xuất bản.</p>
        ) : (
          <form action={saveMapEvent} className="map-admin-form">
            <label>
              Địa điểm
              <select name="place_id">
                {places.filter((p) => p.status === 'published').map((p) => (
                  <option key={p.place_id} value={p.place_id}>{p.title}</option>
                ))}
              </select>
            </label>
            <label>Slug<input name="slug" required minLength={3} maxLength={90} pattern="[a-z0-9-]{3,90}" placeholder="dem-hoi-hoa-le" /></label>
            <label>Tên sự kiện<input name="title" required minLength={3} maxLength={120} /></label>
            <label>Mô tả<input name="summary" maxLength={400} /></label>
            <label>Bắt đầu (giờ Việt Nam)<input type="datetime-local" name="starts_at" required /></label>
            <label>Kết thúc (giờ Việt Nam)<input type="datetime-local" name="ends_at" required /></label>
            <label>Sức chứa<input type="number" name="capacity" min="1" max="100000" placeholder="Không giới hạn" /></label>
            <label>Trạng thái<select name="status"><option value="draft">Bản nháp</option><option value="published">Xuất bản</option></select></label>
            <SubmitButton pendingText="Đang tạo…">Tạo sự kiện</SubmitButton>
          </form>
        )}
      </section>
      <section className="panel">
        <h2>Sự kiện đang diễn ra / sắp diễn ra</h2>
        {events.map((e: any) => (
          <form action={saveMapEvent} className="map-admin-edit" key={e.event_id}>
            <input type="hidden" name="event_id" value={e.event_id} />
            <div className="section-heading">
              <div>
                <h3>{e.title}</h3>
                <small>{e.place_title} · {PLACE_STATUS_LABELS[e.status] ?? e.status} · {e.going_count} người đăng ký</small>
              </div>
            </div>
            <div className="map-admin-form">
              <label>
                Địa điểm
                <select name="place_id" defaultValue={e.place_id}>
                  {places.filter((p) => p.status === 'published').map((p) => (
                    <option key={p.place_id} value={p.place_id}>{p.title}</option>
                  ))}
                </select>
              </label>
              <label>Slug<input name="slug" defaultValue={e.slug} required minLength={3} maxLength={90} pattern="[a-z0-9-]{3,90}" /></label>
              <label>Tên sự kiện<input name="title" defaultValue={e.title} required minLength={3} maxLength={120} /></label>
              <label>Mô tả<input name="summary" defaultValue={e.summary} maxLength={400} /></label>
              <label>Bắt đầu<input type="datetime-local" name="starts_at" defaultValue={toVietnamDatetimeLocal(e.starts_at)} required /></label>
              <label>Kết thúc<input type="datetime-local" name="ends_at" defaultValue={toVietnamDatetimeLocal(e.ends_at)} required /></label>
              <label>Sức chứa<input type="number" name="capacity" min="1" max="100000" defaultValue={e.capacity ?? ''} /></label>
              <label>
                Trạng thái
                <select name="status" defaultValue={e.status}>
                  <option value="draft">Bản nháp</option>
                  <option value="published">Xuất bản</option>
                  <option value="cancelled">Hủy</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </label>
            </div>
            <SubmitButton pendingText="Đang cập nhật…">Cập nhật sự kiện</SubmitButton>
          </form>
        ))}
        {events.length === 0 && <p className="muted">Chưa có sự kiện đã xuất bản.</p>}
      </section>
    </main>
  );
}
