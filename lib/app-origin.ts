export function parseAppOrigin(value: unknown): URL | null {
 if (typeof value !== 'string' || !value.trim()) return null;
 try {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return null;
  return url;
 } catch { return null; }
}
