'use server';
import { authClient } from '../../lib/auth';
import { isCommunityUuid } from '../../lib/community-security';
import { isMapSlug, isValidMapCoordinates, MAP_CATEGORIES } from '../../lib/map-security';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

async function activeClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) throw new Error('unauthorized');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) throw new Error('inactive_session');
  return client;
}

async function requireActiveClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  return client;
}

export async function checkinAtPlace(placeId: string, latitude: number, longitude: number, idempotencyKey: string) {
  if (!isCommunityUuid(placeId) || !isCommunityUuid(idempotencyKey) || !isValidMapCoordinates(latitude, longitude)) {
    return { ok: false, message: 'Thông tin check-in không hợp lệ.' };
  }
  try {
    const client = await activeClient();
    const { data, error } = await client.rpc('dx_map_checkin', {
      p_place_id: placeId, p_latitude: latitude, p_longitude: longitude, p_idempotency_key: idempotencyKey,
    });
    if (error || !data?.status) return { ok: false, message: 'Không thể check-in lúc này. Vui lòng thử lại.' };
    if (data?.status === 'outside_radius') return { ok: false, message: 'Bạn đang ở ngoài phạm vi check-in của địa điểm.' };
    if (data?.status === 'rate_limited') return { ok: false, message: 'Bạn đã thử check-in quá nhiều lần. Hãy đợi 15 phút rồi thử lại.' };
    revalidatePath('/map'); revalidatePath('/account'); revalidatePath('/store/wallet');
    if (data.status === 'already_processed') return { ok: true, message: 'Lượt check-in đã được ghi nhận trước đó. Điểm thưởng không cộng lại.' };
    if (!['already_checked_in', 'daily_limit_reached', 'checked_in'].includes(data.status)) return { ok: false, message: 'Chưa xác định được kết quả check-in.' };
    return { ok: true, message: data.status === 'already_checked_in'
      ? 'Bạn đã check-in địa điểm này hôm nay.'
      : data?.status === 'daily_limit_reached'
        ? 'Bạn đã đạt giới hạn 3 địa điểm mỗi ngày.'
        : `Check-in thành công · +${Number(data?.xp ?? 0)} XP · +${Number(data?.coins ?? 0)} Coin.` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.message === 'inactive_session'
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để check-in.'
        : 'Bạn cần đăng nhập và xác thực tài khoản để check-in.',
    };
  }
}

export async function rsvpMapEvent(eventId: string, going: boolean) {
  if (!isCommunityUuid(eventId)) return { ok: false, message: 'Sự kiện không hợp lệ.' };
  try {
    const client = await activeClient();
    const { error } = await client.rpc('dx_map_event_rsvp', { p_event_id: eventId, p_going: going });
    if (error) return { ok: false, message: error.message.includes('event full') ? 'Sự kiện đã đủ chỗ.' : 'Không thể cập nhật đăng ký.' };
    revalidatePath('/map');
    return { ok: true, message: going ? 'Đã đăng ký tham gia sự kiện.' : 'Đã hủy đăng ký.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.message === 'inactive_session'
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để đăng ký sự kiện.'
        : 'Bạn cần đăng nhập để đăng ký sự kiện.',
    };
  }
}

export async function shareMapPlace(form: FormData) {
  const placeId = String(form.get('place_id') ?? '');
  const conversationId = String(form.get('conversation_id') ?? '');
  if (!isCommunityUuid(placeId) || !isCommunityUuid(conversationId)) redirect('/map?status=invalid');
  const client = await requireActiveClient();
  const { error } = await client.rpc('dx_map_share_place', { p_conversation_id: conversationId, p_place_id: placeId });
  if (error) redirect('/map?status=share_failed');
  revalidatePath('/community');
  redirect('/community?status=place_shared');
}

export async function saveMapPlace(form: FormData) {
  const rawId = String(form.get('place_id') ?? '').trim();
  const placeId = rawId || null;
  const slug = String(form.get('slug') ?? '').trim();
  const title = String(form.get('title') ?? '').trim();
  const summary = String(form.get('summary') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const category = String(form.get('category') ?? 'other');
  const countryCode = String(form.get('country_code') ?? '').trim().toUpperCase();
  const countryName = String(form.get('country_name') ?? '').trim();
  const region = String(form.get('region') ?? '').trim();
  const location = String(form.get('location_label') ?? '').trim();
  const latitude = Number(form.get('latitude'));
  const longitude = Number(form.get('longitude'));
  const zoom = Number(form.get('map_zoom'));
  const radius = Number(form.get('checkin_radius_m'));
  const featured = String(form.get('featured')) === 'true';
  const status = String(form.get('status') ?? 'draft');
  if ((placeId && !isCommunityUuid(placeId)) || !isMapSlug(slug) || title.length < 2 || title.length > 100 || summary.length > 300 || description.length > 3000
    || !MAP_CATEGORIES.includes(category as typeof MAP_CATEGORIES[number]) || !/^[A-Z]{2}$/.test(countryCode) || countryName.length < 2 || countryName.length > 80
    || region.length > 100 || location.length < 2 || location.length > 180 || !isValidMapCoordinates(latitude, longitude)
    || !Number.isInteger(zoom) || zoom < 3 || zoom > 19 || !Number.isInteger(radius) || radius < 50 || radius > 1000
    || !['draft', 'published', 'archived'].includes(status)) redirect('/studio/map?status=invalid');
  const client = await requireActiveClient();
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const { error } = await client.rpc('dx_map_admin_place_save', {
    p_place_id: placeId, p_slug: slug, p_title: title, p_summary: summary, p_description: description, p_category: category,
    p_country_code: countryCode, p_country_name: countryName, p_region: region, p_location_label: location,
    p_latitude: latitude, p_longitude: longitude, p_map_zoom: zoom, p_checkin_radius_m: radius,
    p_featured: featured, p_status: status,
  });
  revalidatePath('/map'); revalidatePath('/studio/map');
  redirect(error ? '/studio/map?status=save_failed' : '/studio/map?status=saved');
}

export async function saveMapEvent(form: FormData) {
  const rawId = String(form.get('event_id') ?? '').trim();
  const eventId = rawId || null;
  const placeId = String(form.get('place_id') ?? '');
  const slug = String(form.get('slug') ?? '').trim();
  const title = String(form.get('title') ?? '').trim();
  const summary = String(form.get('summary') ?? '').trim();
  const startsRaw = String(form.get('starts_at') ?? '');
  const endsRaw = String(form.get('ends_at') ?? '');
  const capacityRaw = String(form.get('capacity') ?? '').trim();
  const capacity = capacityRaw ? Number(capacityRaw) : null;
  const status = String(form.get('status') ?? 'draft');
  const parseLocal = (v: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00+07:00`) : new Date(Number.NaN);
  const starts = parseLocal(startsRaw); const ends = parseLocal(endsRaw);
  if ((eventId && !isCommunityUuid(eventId)) || !isCommunityUuid(placeId) || !isMapSlug(slug) || title.length < 3 || title.length > 120 || summary.length > 400
    || Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts || (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000))
    || !['draft', 'published', 'cancelled', 'archived'].includes(status)) redirect('/studio/map?status=invalid');
  const client = await requireActiveClient();
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const { error } = await client.rpc('dx_map_admin_event_save', {
    p_event_id: eventId, p_place_id: placeId, p_slug: slug, p_title: title, p_summary: summary,
    p_starts_at: starts.toISOString(), p_ends_at: ends.toISOString(), p_capacity: capacity, p_status: status,
  });
  revalidatePath('/map'); revalidatePath('/studio/map');
  if (error?.message === 'capacity below attendance') redirect('/studio/map?status=capacity_low');
  redirect(error ? '/studio/map?status=event_failed' : '/studio/map?status=event_saved');
}
