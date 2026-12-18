export type RuntimeEnv = Record<string, string | undefined>;

export function parseSupabaseOrigin(value: unknown, production = false): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && !production)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function readSupabasePublicConfig(env: RuntimeEnv, production = false) {
  const url = parseSupabaseOrigin(env.SUPABASE_URL, production);
  const anonKey = env.SUPABASE_ANON_KEY;
  if (!url || typeof anonKey !== 'string' || anonKey.trim().length < 20 || anonKey.length > 4096) return null;
  return { url, anonKey };
}

export function readStorageServerConfig(env: RuntimeEnv, production = false) {
  const supabase = readSupabasePublicConfig(env, production);
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabase || typeof serviceRoleKey !== 'string' || serviceRoleKey.trim().length < 20 || serviceRoleKey.length > 4096) return null;
  if (env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY || serviceRoleKey === supabase.anonKey) return null;
  return { ...supabase, serviceRoleKey };
}

export function isOwnedMemberMediaPath(path: unknown, userId: string): path is string {
  if (typeof path !== 'string' || typeof userId !== 'string') return false;
  const escaped = userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.(jpg|png|webp)$`, 'i').test(path);
}
