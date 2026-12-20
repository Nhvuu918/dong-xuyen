import type { CircleMarker, Map as LeafletMap } from 'leaflet';
import type { GeoJsonObject } from 'geojson';

export type MapLocation = { place_id: string; latitude: number; longitude: number; slug: string; title: string; location_label: string };

// Geographic labels on the overview only. Only published places get interactive markers.
const labels = [
  [21.0285,105.8542,'Hà Nội'], [16.0544,108.2022,'Đà Nẵng'], [10.7769,106.7009,'TP. Hồ Chí Minh'],
  [17.9757,102.6331,'Viêng Chăn'], [13.7563,100.5018,'Bangkok'], [11.5564,104.9282,'Phnom Penh'],
] as const;

export function installLayers(
  L: typeof import('leaflet'), active: LeafletMap, land: GeoJsonObject,
  validPlaces: MapLocation[], select: (id: string) => void,
) {
  // Initialize Leaflet's projection before attaching vector layers. A pin
  // queued before the first view can otherwise create an unready renderer.
  const pins = new Map<string, CircleMarker>();
  if (validPlaces.length) {
    const bounds = L.latLngBounds(validPlaces.map(p => L.latLng(Number(p.latitude), Number(p.longitude))));
    active.fitBounds(bounds, { padding:[30,30], maxZoom:7, animate:false });
  } else active.setView([16.1,106.7], 5);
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
  for (const place of validPlaces) {
    const lat = Number(place.latitude), lng = Number(place.longitude);
    const popup = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = place.title;
    const link = document.createElement('a');
    link.href = '/map/' + encodeURIComponent(place.slug);
    link.textContent = 'Chi tiết ↗';
    popup.append(title, document.createElement('br'), place.location_label, document.createElement('br'), link);
    const pin = L.circleMarker([lat,lng], { radius:9, weight:3, className:'atlas-pin', fillOpacity:1 })
      .addTo(active).bindPopup(popup, { maxWidth:215 }).on('click', () => select(place.place_id));
    pins.set(place.place_id, pin);
  }
  visibility();
  return pins;
}
