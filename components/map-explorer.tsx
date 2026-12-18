'use client';
import { useState } from 'react';
import { osmEmbedUrl, osmExternalUrl } from '../lib/map-security';

type Place = {
  place_id: string; slug: string; title: string; summary: string; category: string;
  country_code: string; country_name: string; region: string; location_label: string;
  latitude: number; longitude: number; map_zoom: number; featured: boolean;
};

export default function MapExplorer({ places, hasActiveFilters = false }: { places: Place[]; hasActiveFilters?: boolean }) {
  const [selectedId, setSelectedId] = useState(places[0]?.place_id ?? '');

  const selected = places.find((p) => p.place_id === selectedId) ?? places[0] ?? null;
  const iframeUrl = selected ? osmEmbedUrl(Number(selected.latitude), Number(selected.longitude), Number(selected.map_zoom)) : null;

  return (
    <div className="map-explorer">
      <section className="map-canvas-panel" aria-label="Bản đồ địa điểm">
        {iframeUrl ? (
          <iframe className="map-iframe" src={iframeUrl} title={`Bản đồ ${selected.title}`} loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <div className="map-empty">
            <span>梨</span>
            {hasActiveFilters ? (
              <>
                <strong>Không tìm thấy địa điểm phù hợp</strong>
                <p>Hãy thử nới lỏng từ khóa tìm kiếm hoặc đặt lại bộ lọc danh mục, quốc gia.</p>
                <a className="button-link button-subtle" href="/map">Xóa bộ lọc</a>
              </>
            ) : (
              <>
                <strong>Chưa có địa điểm được xuất bản</strong>
                <p>Admin có thể thêm địa điểm trong Đông Xuyên Studio.</p>
              </>
            )}
          </div>
        )}
        {selected && (
          <div className="map-selected-card">
            <span className="map-pin-mark">✿</span>
            <div>
              <strong>{selected.title}</strong>
              <small>{selected.location_label}</small>
            </div>
            <a href={`/map/${selected.slug}`}>Chi tiết ↗</a>
            <a href={osmExternalUrl(Number(selected.latitude), Number(selected.longitude), Number(selected.map_zoom))} target="_blank" rel="noreferrer">
              Mở bản đồ ↗
            </a>
          </div>
        )}
      </section>
      <section className="map-place-panel" aria-label="Danh sách địa điểm">
        <div className="map-place-list">
          {places.map((place) => {
            const isSelected = selected?.place_id === place.place_id;
            return (
              <button
                type="button"
                aria-pressed={isSelected}
                className={`map-place-row${isSelected ? ' is-selected' : ''}`}
                key={place.place_id}
                onClick={() => setSelectedId(place.place_id)}
              >
                <span className="map-place-symbol">
                  {place.category === 'nature' ? '山' : place.category === 'food' ? '茶' : place.category === 'culture' ? '文' : place.category === 'community' ? '梨' : '✿'}
                </span>
                <span className="map-place-copy">
                  <strong>{place.title}</strong>
                  <small>{place.region ? `${place.region} · ` : ''}{place.country_name}</small>
                  <small>{place.summary}</small>
                </span>
                {place.featured && <span className="map-featured">Nổi bật</span>}
              </button>
            );
          })}
          {places.length === 0 && (
            <div className="muted">
              <p>
                {hasActiveFilters
                  ? 'Không có địa điểm nào khớp bộ lọc hiện tại.'
                  : 'Chưa có địa điểm nào được xuất bản.'}
              </p>
              {hasActiveFilters && <a href="/map">Xóa bộ lọc tìm kiếm</a>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
