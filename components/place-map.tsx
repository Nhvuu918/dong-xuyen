'use client';

import { useEffect, useRef, useState } from 'react';
import type { CircleMarker, Map as LeafletMap } from 'leaflet';
import { installLayers, type MapLocation } from '../lib/map-layers';
import { isValidMapCoordinates } from '../lib/map-security';
import 'leaflet/dist/leaflet.css';
import './place-map.css';

type Props = { places: MapLocation[]; selection: { id:string }; select: (id: string) => void };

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
      const validPlaces = places.filter(p => isValidMapCoordinates(Number(p.latitude), Number(p.longitude)));
      pins.current = installLayers(L, active, land, validPlaces, select);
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
