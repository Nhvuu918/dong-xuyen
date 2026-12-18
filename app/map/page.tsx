import { authClient } from '../../lib/auth';
import { MAP_CATEGORIES } from '../../lib/map-security';
import { SubNav } from '../../components/sub-nav';
import MapExplorer from '../../components/map-explorer';
import MapEventRsvp from '../../components/map-event-rsvp';

export const dynamic = 'force-dynamic';

type Place = {
  place_id: string; slug: string; title: string; summary: string; category: string;
  country_code: string; country_name: string; region: string; location_label: string;
  latitude: number; longitude: number; map_zoom: number; featured: boolean;
};
type Event = {
  event_id: string; place_id: string; place_slug: string; place_title: string; slug: string;
  title: string; summary: string; starts_at: string; ends_at: string; capacity: number | null;
  going_count: number; my_status: string | null;
};
type CheckinRow = {
  checkin_id: string; place_slug: string; place_title: string; created_at: string;
  xp_awarded: number; coins_awarded: number;
};

const categoryNames: Record<string, string> = {
  culture: 'Văn hóa',
  nature: 'Thiên nhiên',
  food: 'Ẩm thực',
  community: 'Cộng đồng',
  event_space: 'Không gian sự kiện',
  other: 'Khác',
};

export default async function MapPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; country?: string; status?: string }> }) {
  const params = await searchParams;
  const query = params.q?.trim() || '';
  const selectedCategory = params.category && MAP_CATEGORIES.includes(params.category as typeof MAP_CATEGORIES[number]) ? params.category : 'all';
  const rawCountry = (params.country ?? '').trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;
  const hasActiveFilters = Boolean(query || selectedCategory !== 'all' || countryCode);

  let places: Place[] = [];
  let allPlacesForCountries: Place[] = [];
  let events: Event[] = [];
  let checkins: CheckinRow[] = [];
  let userId: string | null = null;
  try {
    const client = await authClient();
    const [p, unfilteredPlaces, e, a] = await Promise.all([
      client.rpc('dx_map_places_list', {
        p_query: query || null,
        p_category: selectedCategory !== 'all' ? selectedCategory : null,
        p_country_code: countryCode,
        p_limit: 200,
      }),
      hasActiveFilters
        ? client.rpc('dx_map_places_list', {
            p_query: null,
            p_category: null,
            p_country_code: null,
            p_limit: 200,
          })
        : Promise.resolve({ data: null, error: null }),
      client.rpc('dx_map_events_list', { p_place_id: null, p_limit: 30 }),
      client.auth.getUser(),
    ]);
    if (!p.error && Array.isArray(p.data)) places = p.data as Place[];
    allPlacesForCountries = hasActiveFilters
      ? (!unfilteredPlaces.error && Array.isArray(unfilteredPlaces.data) ? (unfilteredPlaces.data as Place[]) : places)
      : places;
    if (!e.error && Array.isArray(e.data)) events = e.data as Event[];
    if (a.data.user?.email_confirmed_at) {
      const session = await client.rpc('dx_session_active');
      if (!session.error && session.data === true) {
        userId = a.data.user.id;
        const history = await client.rpc('dx_map_my_checkins', { p_limit: 10 });
        if (!history.error && Array.isArray(history.data)) checkins = history.data as CheckinRow[];
      }
    }
  } catch { /* Public map gracefully degrades when backend configuration is absent. */ }

  const countryOptions = Array.from(new Map(allPlacesForCountries.map((p) => [p.country_code, p.country_name])).entries());
  const statusText: Record<string, string> = {
    share_failed: 'Không thể chia sẻ địa điểm. Hãy kiểm tra quyền truy cập cuộc trò chuyện.',
    invalid: 'Thông tin chia sẻ không hợp lệ.',
  };

  return (
    <>
      <main>
        <SubNav
          label="Điều hướng Sơn Hà Đồ"
          items={[
            { href: '/map', label: 'Sơn Hà Đồ', active: true },
            { href: '/map#su-kien', label: 'Sự kiện' },
            ...(userId ? [{ href: '/map#lich-su-checkin', label: 'Lịch sử check-in' }] : []),
            { href: '/community', label: 'Cộng đồng' },
          ]}
        />
        <section className="panel map-hero">
          {params.status && statusText[params.status] && (
            <p role="status" className="dx-status-banner is-error">{statusText[params.status]}</p>
          )}
          <p className="eyebrow">东川 · BẢN ĐỒ ĐÔNG XUYÊN</p>
          <h1>Bản đồ Đông Xuyên</h1>
        <p>Khám phá địa điểm văn hóa, thiên nhiên, ẩm thực và những cuộc gặp gỡ cộng đồng.</p>
        <form action="/map" method="get" className="map-search">
          <input name="q" maxLength={80} defaultValue={query} placeholder="Tìm địa điểm, khu vực…" aria-label="Tìm địa điểm" />
          <select name="category" defaultValue={selectedCategory} aria-label="Lọc theo danh mục">
            <option value="all">Tất cả danh mục</option>
            {MAP_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{categoryNames[cat] ?? cat}</option>
            ))}
          </select>
          <input
            name="country"
            list="dx-map-countries"
            maxLength={2}
            defaultValue={countryCode ?? ''}
            placeholder="Mã quốc gia (VN, JP…)"
            aria-label="Lọc theo mã quốc gia"
          />
          {countryOptions.length > 0 && (
            <datalist id="dx-map-countries">
              {countryOptions.map(([code, name]) => (
                <option key={code} value={code} label={name} />
              ))}
            </datalist>
          )}
          <button type="submit">Tìm kiếm</button>
          {hasActiveFilters && <a className="button-link button-subtle" href="/map">Xóa bộ lọc</a>}
        </form>
      </section>
      <section className="map-section">
        <div className="section-heading">
          <div>
            <h2>Địa điểm khám phá</h2>
            <p>{places.length} địa điểm {hasActiveFilters ? 'khớp bộ lọc hiện tại' : 'đang được xuất bản'}.</p>
          </div>
        </div>
        <MapExplorer places={places} hasActiveFilters={hasActiveFilters} />
      </section>
      {userId && (
        <section className="panel map-checkin-history" id="lich-su-checkin">
          <h2>Lịch sử khám phá của bạn</h2>
          {checkins.length === 0 ? (
            <p className="muted">Bạn chưa check-in địa điểm nào.</p>
          ) : (
            checkins.map((c) => (
              <div className="map-event-admin-row" key={c.checkin_id}>
                <div>
                  <strong><a href={`/map/${c.place_slug}`}>{c.place_title}</a></strong>
                  <small>{new Date(c.created_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</small>
                </div>
                <span>+{Number(c.xp_awarded).toLocaleString('vi-VN')} XP · +{Number(c.coins_awarded).toLocaleString('vi-VN')} Coin</span>
              </div>
            ))
          )}
        </section>
      )}
      <section className="panel map-events" id="su-kien">
        <div className="section-heading">
          <div>
            <h2>Sự kiện sắp diễn ra</h2>
            <p>Đăng ký tham gia những hoạt động tại các địa điểm Đông Xuyên.</p>
          </div>
        </div>
        {events.length === 0 ? (
          <p className="muted">Chưa có sự kiện sắp diễn ra.</p>
        ) : (
          <div className="map-event-grid">
            {events.map((event) => (
              <article className="map-event-card" key={event.event_id}>
                <small>{event.place_title}</small>
                <h3><a href={`/map/${event.place_slug}`}>{event.title}</a></h3>
                <p>{event.summary}</p>
                <div className="map-event-meta">
                  <span>{new Date(event.starts_at).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })}</span>
                  <span>{Number(event.going_count).toLocaleString('vi-VN')}{event.capacity ? `/${Number(event.capacity).toLocaleString('vi-VN')}` : ''} người</span>
                </div>
                {userId ? <MapEventRsvp eventId={event.event_id} initialStatus={event.my_status} /> : <a href="/login">Đăng nhập để tham gia</a>}
              </article>
            ))}
          </div>
        )}
      </section>
      </main>
      <footer className="muted" style={{ maxWidth: '1240px', paddingInline: 'clamp(20px,3vw,44px)', paddingBottom: '28px' }}>
        Đông Xuyên • 东川 — Địa điểm công khai do hệ thống quản lý. · <a href="/notifications">Thông báo</a>
      </footer>
    </>
  );
}
