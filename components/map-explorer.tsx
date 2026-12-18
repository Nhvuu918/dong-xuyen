'use client';
import { useMemo, useState } from 'react';
import { osmEmbedUrl, osmExternalUrl } from '../lib/map-security';

type Place = {
  place_id: string; slug: string; title: string; summary: string; category: string;
  country_code: string; country_name: string; region: string; location_label: string;
  latitude: number; longitude: number; map_zoom: number; featured: boolean;
};
const categoryNames: Record<string, string> = { culture: 'Văn hóa', nature: 'Thiên nhiên', food: 'Ẩm thực', community: 'Cộng đồng', event_space: 'Không gian sự kiện', other: 'Khác' };
export default function MapExplorer({ places }: { places: Place[] }) {
  const [selectedId, setSelectedId] = useState(places[0]?.place_id ?? '');
  const [filter, setFilter] = useState('all');
  const visible = useMemo(() => filter === 'all' ? places : places.filter(p => p.category === filter), [places, filter]);
  const selected = visible.find(p => p.place_id === selectedId) ?? visible[0] ?? null;
  const iframeUrl = selected ? osmEmbedUrl(Number(selected.latitude), Number(selected.longitude), Number(selected.map_zoom)) : null;
  return <div className="map-explorer">
    <section className="map-canvas-panel" aria-label="Bản đồ địa điểm">
      {iframeUrl ? <iframe className="map-iframe" src={iframeUrl} title={`Bản đồ ${selected.title}`} loading="lazy" referrerPolicy="no-referrer" /> : <div className="map-empty"><span>梨</span><strong>Chưa có địa điểm được xuất bản</strong><p>Admin có thể thêm địa điểm trong Đông Xuyên Studio.</p></div>}
      {selected && <div className="map-selected-card"><span className="map-pin-mark">✿</span><div><strong>{selected.title}</strong><small>{selected.location_label}</small></div><a href={`/map/${selected.slug}`}>Chi tiết ↗</a><a href={osmExternalUrl(Number(selected.latitude), Number(selected.longitude), Number(selected.map_zoom))} target="_blank" rel="noreferrer">Mở bản đồ ↗</a></div>}
    </section>
    <section className="map-place-panel">
      <div className="map-filter-row"><label htmlFor="map-category-filter">Danh mục</label><select id="map-category-filter" value={filter} onChange={(e: { target: { value: string } }) => setFilter(e.target.value)}><option value="all">Tất cả địa điểm</option>{Object.entries(categoryNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
      <div className="map-place-list">{visible.map(place=><button type="button" className={`map-place-row${selected?.place_id===place.place_id?' is-selected':''}`} key={place.place_id} onClick={()=>setSelectedId(place.place_id)}>
        <span className="map-place-symbol">{place.category==='nature'?'山':place.category==='food'?'茶':place.category==='culture'?'文':place.category==='community'?'梨':'✿'}</span>
        <span className="map-place-copy"><strong>{place.title}</strong><small>{place.region ? `${place.region} · ` : ''}{place.country_name}</small><small>{place.summary}</small></span>
        {place.featured && <span className="map-featured">Nổi bật</span>}
      </button>)}{visible.length===0 && <p className="muted">Không có địa điểm thuộc danh mục này.</p>}</div>
    </section>
  </div>;
}
