'use client';
import { useCallback, useRef, useState } from 'react';
import PlaceMap from './place-map';
import { isValidMapCoordinates, osmExternalUrl } from '../lib/map-security';

type Place = {
  place_id: string; slug: string; title: string; summary: string; category: string;
  country_code: string; country_name: string; region: string; location_label: string;
  latitude: number; longitude: number; map_zoom: number; featured: boolean;
};

export default function MapExplorer({ places, hasActiveFilters = false, errorMessage }: { places: Place[]; hasActiveFilters?: boolean; errorMessage?: string }) {
  const panel = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState({ id:'' });
  const select = useCallback((id: string) => setSelection({ id }), []);

  const selected = places.find((p) => p.place_id === selection.id) ?? null;
  return (
    <div className={places.length ? 'map-explorer' : 'map-explorer overview-only'}>
      <section ref={panel} className="map-canvas-panel" aria-label="Bản đồ địa điểm">
        <PlaceMap places={places} selection={selection} select={select} />
        <small className="muted atlas-note">Bản đồ tổng quan · Kéo để di chuyển, dùng + / − hoặc hai ngón để thu phóng.</small>
        {selected && isValidMapCoordinates(Number(selected.latitude), Number(selected.longitude)) && (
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
                onClick={() => {
                  select(place.place_id);
                  panel.current?.scrollIntoView({ block:'center' });
                }}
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
              <p role={errorMessage ? 'alert' : 'status'}>
                {errorMessage || (hasActiveFilters
                  ? 'Không có địa điểm nào khớp bộ lọc hiện tại.'
                  : 'Chưa có địa điểm nào được xuất bản.')}
              </p>
              {errorMessage && <button type="button" onClick={() => location.reload()}>Tải lại danh sách</button>}
              {hasActiveFilters && <a href="/map?view=places">Xóa bộ lọc tìm kiếm</a>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
