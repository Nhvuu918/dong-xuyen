import { authClient } from '../../../lib/auth';
import { osmEmbedUrl, osmExternalUrl } from '../../../lib/map-security';
import { notFound } from 'next/navigation';
import { SubNav } from '../../../components/sub-nav';
import { SubmitButton } from '../../../components/submit-button';
import MapCheckin from '../../../components/map-checkin';
import MapEventRsvp from '../../../components/map-event-rsvp';
import { shareMapPlace } from '../actions';

export const dynamic = 'force-dynamic';

type Place = {
  place_id: string; slug: string; title: string; summary: string; description: string;
  category: string; country_code: string; country_name: string; region: string;
  location_label: string; latitude: number; longitude: number; map_zoom: number;
  featured: boolean; checkin_radius_m: number;
};
type Event = {
  event_id: string; place_id: string; place_slug: string; place_title: string;
  slug: string; title: string; summary: string; starts_at: string; ends_at: string;
  capacity: number | null; going_count: number; my_status: string | null;
};

export default async function MapPlacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let place: Place | null = null;
  let events: Event[] = [];
  let userId: string | null = null;
  let conversations: Array<{ conversation_id: string; title: string }> = [];
  try {
    const client = await authClient();
    const [p, e, a] = await Promise.all([
      client.rpc('dx_map_place_get', { p_slug: slug }),
      client.rpc('dx_map_events_list', { p_place_id: null, p_limit: 100 }),
      client.auth.getUser(),
    ]);
    if (!p.error && Array.isArray(p.data) && p.data[0]) place = p.data[0] as Place;
    if (!e.error && Array.isArray(e.data)) events = (e.data as Event[]).filter((x) => x.place_id === place?.place_id);
    if (a.data.user?.email_confirmed_at) {
      const s = await client.rpc('dx_session_active');
      if (!s.error && s.data === true) {
        userId = a.data.user.id;
        const c = await client.rpc('dx_list_conversations');
        if (!c.error && Array.isArray(c.data)) conversations = c.data as typeof conversations;
      }
    }
  } catch { /* Backend is optional until configured. */ }
  if (!place) notFound();

  const embedUrl = osmEmbedUrl(Number(place.latitude), Number(place.longitude), Number(place.map_zoom));
  const externalUrl = osmExternalUrl(Number(place.latitude), Number(place.longitude), Number(place.map_zoom));

  return (
    <main>
      <SubNav
        label="Điều hướng địa điểm"
        breadcrumbs={[
          { href: '/map', label: 'Sơn Hà Đồ' },
          { label: place.title },
        ]}
        items={[
          { href: '/map?view=places', label: 'Tất cả địa điểm' },
          { href: '/map?view=places#su-kien', label: 'Sự kiện' },
          { href: '/community', label: 'Cộng đồng' },
        ]}
      />
      <section className="panel map-place-detail">
        <p className="eyebrow">{place.country_name}{place.region ? ` · ${place.region}` : ''}</p>
        <h1>{place.title}</h1>
        <p className="map-place-summary">{place.summary}</p>
        <p>{place.description}</p>
        <p className="muted">{place.location_label}</p>
        <div className="map-canvas-panel" aria-label={`Bản đồ ${place.title}`}>
          <iframe className="map-iframe" src={embedUrl} title={`Bản đồ ${place.title}`} loading="lazy" referrerPolicy="no-referrer" />
          <div className="map-selected-card">
            <span className="map-pin-mark">✿</span>
            <div>
              <strong>{place.title}</strong>
              <small>{place.location_label}</small>
            </div>
            <a href={externalUrl} target="_blank" rel="noreferrer">Mở bản đồ ↗</a>
          </div>
        </div>
        <div className="map-detail-actions">
          <p className="dx-status-banner is-info">
            Phạm vi check-in: trong bán kính <strong>{Number(place.checkin_radius_m).toLocaleString('vi-VN')} m</strong> quanh tọa độ địa điểm.
          </p>
          {userId ? <MapCheckin placeId={place.place_id} checkinRadiusM={Number(place.checkin_radius_m)} /> : <p><a href="/login">Đăng nhập</a> để check-in và nhận thưởng XP/Coin.</p>}
        </div>
        {userId && conversations.length > 0 && (
          <form action={shareMapPlace} className="map-share-form">
            <input type="hidden" name="place_id" value={place.place_id} />
            <label>
              Chia sẻ địa điểm vào cuộc trò chuyện
              <select name="conversation_id" required>
                {conversations.map((c) => (
                  <option key={c.conversation_id} value={c.conversation_id}>{c.title}</option>
                ))}
              </select>
            </label>
            <SubmitButton pendingText="Đang chia sẻ…">Chia sẻ vào chat</SubmitButton>
          </form>
        )}
      </section>
      {events.length > 0 && (
        <section className="panel">
          <h2>Sự kiện tại địa điểm</h2>
          <div className="map-event-grid">
            {events.map((e) => (
              <article className="map-event-card" key={e.event_id}>
                <h3>{e.title}</h3>
                <p>{e.summary}</p>
                <div className="map-event-meta">
                  <span>{new Date(e.starts_at).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })}</span>
                  <span>{Number(e.going_count).toLocaleString('vi-VN')}{e.capacity ? `/${Number(e.capacity).toLocaleString('vi-VN')}` : ''} người</span>
                </div>
                {userId ? <MapEventRsvp eventId={e.event_id} initialStatus={e.my_status} /> : <a href="/login">Đăng nhập để tham gia</a>}
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
