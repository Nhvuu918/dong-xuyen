import { isCommunityUuid } from './community-security.ts';

const categories = new Set(['all', 'friends', 'messages', 'groups', 'economy', 'games', 'wall', 'system']);

function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// Rebuild a fixed local path. Never copy the origin, fragments, status or arbitrary parameters.
export function notificationFailurePath(status: 'invalid' | 'read_failed', input: unknown, origin?: string) {
  const result = new URLSearchParams({ status });
  const fallback = '/notifications?' + result;
  if (typeof input !== 'string' || input.length > 2048) return fallback;
  try {
    const local = /^\/notifications(?:\?|$)/.test(input);
    if (!local && !origin) return fallback;
    const url = new URL(input, origin || 'https://local.invalid');
    if ((!local && url.origin !== origin) || url.pathname !== '/notifications' || url.username || url.password) return fallback;
    const single = (key: string) => {
      const values = url.searchParams.getAll(key);
      return values.length === 1 ? values[0] : '';
    };
    const category = single('category');
    if (categories.has(category)) result.set('category', category);
    if (single('unread') === '1') result.set('unread', '1');
    const from = single('from'), to = single('to');
    if (!validDay(from) || !validDay(to) || (from <= to && Date.parse(to) - Date.parse(from) <= 366 * 86400000)) {
      if (validDay(from)) result.set('from', from);
      if (validDay(to)) result.set('to', to);
    }
    const before = single('before'), cursor = single('cursor');
    if (isCommunityUuid(cursor) && validDay(before.slice(0, 10)) &&
        /^\d{4}-\d{2}-\d{2}T[0-2]\d:[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(before) &&
        Number.isFinite(Date.parse(before))) {
      result.set('before', before);
      result.set('cursor', cursor);
    }
    return '/notifications?' + result;
  } catch { return fallback; }
}
