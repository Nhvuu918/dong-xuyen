import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { SubNav } from '../navigation';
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

export default async function StudioMapPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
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
  const events = (eventsResult.data ?? []) as MapEvent[];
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
      <SubNav current="map" />
      <section className="panel">
        <p className="eyebrow">
          <span lang="zh-Hans">东川</span> · BẢN ĐỒ &amp; SỰ KIỆN
        </p>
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
        <PlaceForm />
      </section>
      <section className="panel">
        <h2>Địa điểm đang quản lý</h2>
        {places.map((p) => (
          <details className="studio-edit" key={p.place_id}>
            <summary>
              <strong>{p.title}</strong> ·{' '}
              <small>
                {p.slug} · {PLACE_STATUS_LABELS[p.status] ?? p.status}
              </small>
            </summary>{' '}
            <a href={`/map/${p.slug}`}>Xem ↗</a>
            <PlaceForm p={p} />
          </details>
        ))}
        {places.length === 0 && <p className="muted">Chưa có địa điểm. Hãy thêm địa điểm đầu tiên.</p>}
      </section>
      <section className="panel">
        <h2>Tạo sự kiện</h2>
        {places.filter((p) => p.status === 'published').length === 0 ? (
          <p className="muted">Cần có ít nhất một địa điểm đã xuất bản.</p>
        ) : (
          <EventForm places={places} />
        )}
      </section>
      <section className="panel">
        <h2>Sự kiện đang diễn ra / sắp diễn ra</h2>
        {events.map((e) => (
          <details className="studio-edit" key={e.event_id}>
            <summary>
              <strong>{e.title}</strong> ·{' '}
              <small>
                {e.place_title} · {PLACE_STATUS_LABELS[e.status] ?? e.status} · {e.going_count} người đăng ký
              </small>
            </summary>
            <EventForm e={e} places={places} />
          </details>
        ))}
        {events.length === 0 && <p className="muted">Chưa có sự kiện đã xuất bản.</p>}
      </section>
    </main>
  );
}

type MapEvent = {
  event_id: string;
  title: string;
  slug: string;
  place_id: string;
  place_title: string;
  status: string;
  going_count: number;
  capacity: number | null;
  starts_at: string;
  ends_at: string;
  summary: string;
};
function PlaceForm({ p }: { p?: Place }) {
  return (
    <form action={saveMapPlace} className="map-admin-edit">
      {p && <input type="hidden" name="place_id" value={p.place_id} />}
      <div className="map-admin-form">
        <label>
          Slug
          <input
            name="slug"
            defaultValue={p?.slug}
            required
            minLength={3}
            maxLength={90}
            pattern="[a-z0-9-]{3,90}"
          />
        </label>
        <label>
          Tên
          <input name="title" defaultValue={p?.title} required minLength={2} maxLength={100} />
        </label>
        <label>
          Mô tả ngắn
          <input name="summary" defaultValue={p?.summary} maxLength={300} />
        </label>
        <label>
          Danh mục
          <select name="category" defaultValue={p?.category}>
            <option value="culture">Văn hóa</option>
            <option value="nature">Thiên nhiên</option>
            <option value="food">Ẩm thực</option>
            <option value="community">Cộng đồng</option>
            <option value="event_space">Không gian sự kiện</option>
            <option value="other">Khác</option>
          </select>
        </label>
        <label>
          Mã quốc gia
          <input
            name="country_code"
            defaultValue={p?.country_code ?? 'VN'}
            required
            minLength={2}
            maxLength={2}
            pattern="[A-Za-z]{2}"
          />
        </label>
        <label>
          Quốc gia
          <input
            name="country_name"
            defaultValue={p?.country_name ?? 'Việt Nam'}
            required
            minLength={2}
            maxLength={80}
          />
        </label>
        <label>
          Khu vực
          <input name="region" defaultValue={p?.region} maxLength={100} />
        </label>
        <label>
          Địa chỉ
          <input
            name="location_label"
            defaultValue={p?.location_label}
            required
            minLength={2}
            maxLength={180}
          />
        </label>
        <label>
          Vĩ độ
          <input
            name="latitude"
            type="number"
            step="any"
            min="-90"
            max="90"
            defaultValue={p?.latitude}
            required
          />
        </label>
        <label>
          Kinh độ
          <input
            name="longitude"
            type="number"
            step="any"
            min="-180"
            max="180"
            defaultValue={p?.longitude}
            required
          />
        </label>
        <label>
          Zoom
          <input name="map_zoom" type="number" min="3" max="19" defaultValue={p?.map_zoom ?? 15} required />
        </label>
        <label>
          Bán kính check-in
          <input
            name="checkin_radius_m"
            type="number"
            min="50"
            max="1000"
            defaultValue={p?.checkin_radius_m ?? 300}
            required
          />
        </label>
        <label>
          Chi tiết
          <textarea name="description" defaultValue={p?.description} maxLength={3000} />
        </label>
        <label>
          Nổi bật
          <select name="featured" defaultValue={String(p?.featured ?? false)}>
            <option value="false">Không</option>
            <option value="true">Có</option>
          </select>
        </label>
        <label>
          Trạng thái
          <select name="status" defaultValue={p?.status}>
            <option value="draft">Bản nháp</option>
            <option value="published">Xuất bản</option>
            {p && <option value="archived">Lưu trữ</option>}
          </select>
        </label>
      </div>
      <SubmitButton pendingText="Đang lưu…">{p ? 'Lưu thay đổi' : 'Tạo địa điểm'}</SubmitButton>
    </form>
  );
}
function EventForm({ e, places }: { e?: MapEvent; places: Place[] }) {
  return (
    <form action={saveMapEvent} className="map-admin-edit">
      {e && <input type="hidden" name="event_id" value={e.event_id} />}
      <div className="map-admin-form">
        <label>
          Địa điểm
          <select name="place_id" defaultValue={e?.place_id}>
            {places
              .filter((p) => p.status === 'published')
              .map((p) => (
                <option key={p.place_id} value={p.place_id}>
                  {p.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          Slug
          <input
            name="slug"
            defaultValue={e?.slug}
            required
            minLength={3}
            maxLength={90}
            pattern="[a-z0-9-]{3,90}"
          />
        </label>
        <label>
          Tên sự kiện
          <input name="title" defaultValue={e?.title} required minLength={3} maxLength={120} />
        </label>
        <label>
          Mô tả
          <input name="summary" defaultValue={e?.summary} maxLength={400} />
        </label>
        <label>
          Bắt đầu (giờ Việt Nam)
          <input
            type="datetime-local"
            name="starts_at"
            defaultValue={toVietnamDatetimeLocal(e?.starts_at)}
            required
          />
        </label>
        <label>
          Kết thúc (giờ Việt Nam)
          <input
            type="datetime-local"
            name="ends_at"
            defaultValue={toVietnamDatetimeLocal(e?.ends_at)}
            required
          />
        </label>
        <label>
          Sức chứa
          <input
            type="number"
            name="capacity"
            placeholder="Không giới hạn"
            min="1"
            max="100000"
            defaultValue={e?.capacity ?? ''}
          />
        </label>
        <label>
          Trạng thái
          <select name="status" defaultValue={e?.status}>
            <option value="draft">Bản nháp</option>
            <option value="published">Xuất bản</option>
            {e && <option value="cancelled">Hủy</option>}
            {e && <option value="archived">Lưu trữ</option>}
          </select>
        </label>
      </div>
      <SubmitButton pendingText="Đang cập nhật…">{e ? 'Cập nhật sự kiện' : 'Tạo sự kiện'}</SubmitButton>
    </form>
  );
}
