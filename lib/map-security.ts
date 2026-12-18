export const MAP_CATEGORIES = ['culture', 'nature', 'food', 'community', 'event_space', 'other'] as const;
export type MapCategory = typeof MAP_CATEGORIES[number];

export function isMapSlug(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]{3,90}$/.test(value);
}

export function isValidMapCoordinates(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === 'number' && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && typeof longitude === 'number' && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

export function normalizeMapQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 80) return null;
  return normalized;
}

export function osmEmbedUrl(latitude: number, longitude: number, zoom = 15): string {
  if (!isValidMapCoordinates(latitude, longitude)) throw new TypeError('Invalid map coordinates');
  const safeZoom = Number.isInteger(zoom) ? Math.max(3, Math.min(19, zoom)) : 15;
  const span = Math.max(0.002, 0.18 / Math.pow(2, safeZoom - 10));
  const bbox = [longitude - span, latitude - span, longitude + span, latitude + span].join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

export function osmExternalUrl(latitude: number, longitude: number, zoom = 15): string {
  if (!isValidMapCoordinates(latitude, longitude)) throw new TypeError('Invalid map coordinates');
  const safeZoom = Number.isInteger(zoom) ? Math.max(3, Math.min(19, zoom)) : 15;
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(latitude)}&mlon=${encodeURIComponent(longitude)}#map=${safeZoom}/${latitude}/${longitude}`;
}
