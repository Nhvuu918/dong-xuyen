export const MAX_COMMUNITY_MESSAGE_LENGTH = 4000;
export const MAX_MEMBER_BIO_LENGTH = 500;
export const MAX_MEMBER_IMAGE_BYTES = 5 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isCommunityUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function normalizeCommunityMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const body = value.trim();
  return [...body].length >= 1 && [...body].length <= MAX_COMMUNITY_MESSAGE_LENGTH ? body : null;
}

export function normalizeMemberSearch(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const query = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80);
  return [...query].length >= 2 ? query : null;
}

export function isAllowedMemberImage(type: unknown, size: unknown): boolean {
  return typeof type === 'string' && ['image/jpeg', 'image/png', 'image/webp'].includes(type)
    && typeof size === 'number' && Number.isFinite(size) && size >= 1 && size <= MAX_MEMBER_IMAGE_BYTES;
}

// Room IDs come from the conversation target or the message row visible under RLS.
export function communityReportPath(target: string, id: string, returnTo: unknown, messageRoom?: unknown): string {
  if (!isCommunityUuid(id)) return '/community';
  if (target === 'user' && returnTo === `/members/${id}`) return `/members/${id}`;
  if (target === 'conversation') return `/community/${id}`;
  if (target === 'message' && isCommunityUuid(messageRoom)) return `/community/${messageRoom}`;
  return '/community';
}
