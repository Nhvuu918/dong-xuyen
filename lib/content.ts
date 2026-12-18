import { fallback, parseContent, resolveContentMedia, type Content } from './content-schema';
export type { Content } from './content-schema';

export async function readPublishedContent(): Promise<Content> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return fallback;
  try {
    const origin = new URL(base).origin;
    if (!origin.startsWith('https://')) return fallback;
    const res = await fetch(`${origin}/rest/v1/site_public_content?id=eq.home&select=payload`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return fallback;
    const rows: unknown = await res.json();
    if (!Array.isArray(rows) || rows.length !== 1) return fallback;
    const content = parseContent((rows[0] as { payload?: unknown }).payload, origin);
    return content ? resolveContentMedia(content, origin) : fallback;
  } catch {
    return fallback;
  }
}
