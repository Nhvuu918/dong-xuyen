'use client';

import { useEffect, useRef, useState } from 'react';
import type { CircleMarker, Map as LeafletMap } from 'leaflet';
import { isValidMapCoordinates } from '../lib/map-security';
import 'leaflet/dist/leaflet.css';
import './place-map.css';

type Location = { place_id: string; latitude: number; longitude: number; slug: string; title: string; location_label: string };
type Props = { places: Location[]; selection: { id:string }; select: (id: string) => void };

// Geographic labels on the overview only. Only published places get interactive markers.
const labels = [
  [21.0285,105.8542,'Hà Nội'], [16.0544,108.2022,'Đà Nẵng'], [10.7769,106.7009,'TP. Hồ Chí Minh'],
  [17.9757,102.6331,'Viêng Chăn'], [13.7563,100.5018,'Bangkok'], [11.5564,104.9282,'Phnom Penh'],
] as const;

export default function PlaceMap({ places, selection, select }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const pins = useRef(new Map<string, CircleMarker>());
  const [state, setState] = useState<'loading'|'ready'|'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let instance: LeafletMap | undefined;
    let observer: ResizeObserver | undefined;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { controller.abort(); setState('error'); }, 12000);
    setState('loading');
    async function init() {
      const [L, land] = await Promise.all([
        import('leaflet'),
        fetch('/geography/world-50m.json', { signal: controller.signal }).then(response => {
          if (!response.ok) throw new Error();
          return response.json();
        }),
      ]);
      if (controller.signal.aborted || !host.current) return;
      if (!land?.features?.length) throw new Error();
      instance = L.map(host.current, {
        minZoom:2, maxZoom:8, zoomSnap:.5, scrollWheelZoom:false, zoomControl:false,
        maxBounds:[[-85,-180],[85,180]], maxBoundsViscosity:1,
      });
      const active = instance;
      L.control.zoom({ zoomInTitle:'Phóng to', zoomOutTitle:'Thu nhỏ' }).addTo(active);
      active.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
      L.geoJSON(land, {
        interactive:false, style:{ className:'atlas-land', weight:1.1, fillOpacity:1 },
        attribution:'<a href="/geography/NOTICE.txt">Natural Earth</a>',
      }).addTo(active);
      const names = L.layerGroup();
      for (const [lat, lng, label] of labels) {
        L.marker([lat,lng], { interactive:false, keyboard:false,
          icon:L.divIcon({ className:'atlas-label', html:label, iconSize:[0,0] }),
        }).addTo(names);
      }
      const visibility = () => {
        if (active.getZoom() >= 5) names.addTo(active);
        else names.remove();
      };
      active.on('zoomend', visibility);
      const bounds = L.latLngBounds([]);
      for (const place of places) {
        const lat = Number(place.latitude), lng = Number(place.longitude);
        if (!isValidMapCoordinates(lat,lng)) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = place.title;
        const link = document.createElement('a');
        link.href = '/map/' + encodeURIComponent(place.slug);
        link.textContent = 'Chi tiết ↗';
        popup.append(title, document.createElement('br'), place.location_label, document.createElement('br'), link);
        const pin = L.circleMarker([lat,lng], { radius:9, weight:3, className:'atlas-pin', fillOpacity:1 })
          .addTo(active).bindPopup(popup, { maxWidth:215 }).on('click', () => select(place.place_id));
        pins.current.set(place.place_id, pin);
        bounds.extend([lat,lng]);
      }
      if (bounds.isValid()) active.fitBounds(bounds, { padding:[30,30], maxZoom:7 });
      else active.setView([16.1,106.7], 5);
      visibility();
      observer = new ResizeObserver(() => active.invalidateSize({pan:false}));
      observer.observe(host.current);
      map.current = active;
      setState('ready');
    }
    init().catch(() => {
      if (!controller.signal.aborted) setState('error');
    }).finally(() => clearTimeout(timeout));
    return () => {
      controller.abort();
      clearTimeout(timeout);
      observer?.disconnect();
      instance?.remove();
      map.current = null;
      pins.current.clear();
    };
  }, [places, attempt, select]);

  useEffect(() => {
    const pin = pins.current.get(selection.id);
    if (pin && state === 'ready') {
      map.current?.setView(pin.getLatLng(), 7, { animate:false });
      pin.openPopup();
    }
  }, [selection, state]);

  return <div className="atlas">
    <div className="atlas-view" role="region" aria-label="Bản đồ tương tác" ref={host} />
    {state === 'loading' && <p role="status">Đang mở bản đồ…</p>}
    {state === 'error' && <div role="alert">
      <p>Không tải được bản đồ. Kiểm tra kết nối rồi thử lại.</p>
      <button type="button" onClick={() => setAttempt(n => n+1)}>Thử lại</button>
    </div>}
  </div>;
}
