'use server';

import { artwork, categoryFor, slots, type ArtItem } from '../../lib/cosmetics';
import { matchesQuote, paymentError, trustedReceipt, samePurchase } from '../../lib/store-integrity';
import { authClient } from '../../lib/auth';
import { isCommunityUuid } from '../../lib/community-security';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

async function activeClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  return { client, user };
}

export async function addStoreItem(form: FormData) {
  const productId = String(form.get('product_id') ?? '');
  if (!isCommunityUuid(productId)) redirect('/store?status=invalid');
  const { client } = await activeClient();
  const { data,error } = await client.rpc('dx_store_cart_add', { p_product_id: productId });
  revalidatePath('/store');
  redirect(error || data!==true ? '/store?status=add_failed' : '/store?status=added');
}

export async function removeStoreItem(form: FormData) {
  const productId = String(form.get('product_id') ?? '');
  if (!isCommunityUuid(productId)) redirect('/store?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_store_cart_remove', { p_product_id: productId });
  revalidatePath('/store');
  redirect(error || data !== true ? '/store?status=remove_failed' : '/store?status=removed');
}

export async function quoteStoreCheckout(form: FormData) {
  const recipientRaw = String(form.get('recipient_id') ?? '').trim();
  const promoRaw = String(form.get('promo_code') ?? '').trim().toUpperCase();
  if ((recipientRaw && !isCommunityUuid(recipientRaw)) || (promoRaw && !/^[A-Z0-9-]{3,24}$/.test(promoRaw))) {
    return { status: 'invalid' as const };
  }
  const { client, user } = await activeClient();
  if (user.id === recipientRaw) return { status: 'invalid' as const };
  const { data, error } = await client.rpc('dx_store_checkout_quote', {
    p_recipient_id: recipientRaw || null,
    p_promo_code: promoRaw || null,
  });
  if (error) return { status: paymentError(error.message) };
  if (!data || !Array.isArray(data.items) || !data.items.length
    || !Number.isSafeInteger(data.subtotal_coins) || data.subtotal_coins <= 0
    || !Number.isSafeInteger(data.discount_coins) || data.discount_coins < 0
    || !Number.isSafeInteger(data.total_coins) || data.total_coins < 0
    || data.subtotal_coins - data.discount_coins !== data.total_coins) {
    return { status: 'unconfirmed' as const };
  }
  return {
    status: 'quoted' as const,
    quote: JSON.stringify(data.items),
    subtotal: data.subtotal_coins as number,
    discount: data.discount_coins as number,
    total: data.total_coins as number,
    promoCode: (data.promo_code ?? '') as string,
  };
}

export async function checkoutStoreCart(form: FormData) {
  const idempotencyKey = String(form.get('idempotency_key') ?? '');
  const recipientRaw = String(form.get('recipient_id') ?? '').trim();
  const promoRaw = String(form.get('promo_code') ?? '').trim().toUpperCase();
  const expected = String(form.get('quote') ?? '');
  const expectedSubtotalRaw = form.get('expected_subtotal');
  const expectedTotalRaw = form.get('expected_total');
  if (!isCommunityUuid(idempotencyKey) || (recipientRaw && !isCommunityUuid(recipientRaw)) ||
    (promoRaw && !/^[A-Z0-9-]{3,24}$/.test(promoRaw)) || !expected || expected.length>16000) return { status:'invalid' };
  let expectedItems: unknown[];
  try {
    const parsed = JSON.parse(expected);
    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 20) return { status: 'invalid' };
    expectedItems = parsed;
  } catch {
    return { status: 'invalid' };
  }
  const derivedSubtotal = expectedItems.reduce<number>((sum, item) => {
    const price = Array.isArray(item) ? Number(item[1]) : NaN;
    return Number.isSafeInteger(price) && price > 0 ? sum + price : NaN;
  }, 0);
  if (!Number.isSafeInteger(derivedSubtotal) || derivedSubtotal <= 0) return { status: 'invalid' };
  const expectedSubtotal = expectedSubtotalRaw !== null && String(expectedSubtotalRaw) !== '' ? Number(expectedSubtotalRaw) : derivedSubtotal;
  const expectedTotal = expectedTotalRaw !== null && String(expectedTotalRaw) !== '' ? Number(expectedTotalRaw) : (promoRaw ? NaN : derivedSubtotal);
  if (!Number.isSafeInteger(expectedSubtotal) || expectedSubtotal <= 0 || !Number.isSafeInteger(expectedTotal) || expectedTotal < 0 || expectedTotal > expectedSubtotal) {
    return { status: 'invalid' };
  }
  const { client, user } = await activeClient();
  if (form.get('buyer') !== user.id || user.id === recipientRaw) return { status:'invalid' };

  // Pre-flight check guards stale views; RPC 052 re-locks and verifies quote atomically.
  const cart = await client.rpc('dx_store_cart_get');
  if (cart.error || !Array.isArray(cart.data)) return { status:'unconfirmed' };
  if (!matchesQuote(cart.data,expected,Boolean(recipientRaw))) return { status:'changed' };
  const { data, error } = await client.rpc('dx_store_checkout', {
    p_idempotency_key: idempotencyKey,
    p_recipient_id: recipientRaw || null,
    p_promo_code: promoRaw || null,
    p_expected_items: expectedItems,
    p_expected_subtotal: expectedSubtotal,
    p_expected_total: expectedTotal,
  });
  if (error) return { status:paymentError(error.message) };
  if (data?.status!=='paid' || !isCommunityUuid(data.order_id)) return {status:'unconfirmed'};
  const detail=await client.rpc('dx_store_order_detail',{p_order_id:data.order_id});
  const receipt=detail.data;
  if (detail.error || !trustedReceipt(receipt) || receipt.id!==data.order_id || !samePurchase(cart.data,receipt.items) ||
    receipt.total_coins!==data.total_coins || receipt.discount_coins!==data.discount_coins ||
    receipt.total_coins!==expectedTotal || receipt.subtotal_coins!==expectedSubtotal ||
    receipt.recipient_id!==(recipientRaw||user.id)) return {status:'unconfirmed'};
  revalidatePath('/store'); revalidatePath('/store/wallet'); revalidatePath('/store/orders');
  return {status:'paid',orderId:receipt.id};
}

export async function equipStoreItem(form: FormData) {
  const productId = String(form.get('product_id') ?? '');
  if (!isCommunityUuid(productId)) redirect('/store/orders?status=invalid');
  const { client, user } = await activeClient();
  const { data,error } = await client.rpc('dx_store_equip_item', { p_product_id: productId });
  revalidatePath('/store/orders'); revalidatePath('/store'); revalidatePath('/account'); revalidatePath('/members/' + user.id);
  redirect(error || data!==true ? '/store/orders?status=equip_failed' : '/store/orders?status=equipped');
}

export async function unequipStoreItem(form: FormData) {
  const productType = String(form.get('product_type') ?? '');
  if (!['profile_frame','profile_theme','badge'].includes(productType)) redirect('/store/orders?status=invalid');
  const { client, user } = await activeClient();
  const { error, data } = await client.rpc('dx_store_unequip_item', { p_product_type: productType });
  revalidatePath('/store/orders'); revalidatePath('/store'); revalidatePath('/account'); revalidatePath('/members/' + user.id);
  redirect(error || data !== true ? '/store/orders?status=unequip_failed' : '/store/orders?status=unequipped');
}

export async function sendStoreCoins(form: FormData) {
  const recipient = String(form.get('recipient_id') ?? '');
  const amount = Number(form.get('amount'));
  const note = String(form.get('note') ?? '').trim();
  const key = String(form.get('idempotency_key') ?? '');
  if (!isCommunityUuid(recipient) || !isCommunityUuid(key) || !Number.isInteger(amount) || amount < 1 || amount > 100 || note.length > 120) redirect('/store/wallet?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_store_coin_transfer', { p_recipient: recipient, p_amount: amount, p_note: note, p_idempotency_key: key });
  revalidatePath('/store/wallet');
  if (error?.message === 'transfer key conflict') redirect('/store/wallet?status=key_conflict');
  if (error?.message === 'insufficient coins') redirect('/store/wallet?status=insufficient');
  if (error && ['42501', '22023', '54000'].includes(error.code)) redirect('/store/wallet?status=transfer_failed');
  // A transport failure may arrive after commit. Only a receipt proves success.
  if (error || !isCommunityUuid(data)) return { status: 'unconfirmed' as const };
  redirect('/store/wallet?status=sent');
}

export async function applySeller(form: FormData) {
  const name = String(form.get('store_name') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  if (name.length < 2 || name.length > 60 || description.length > 500) redirect('/store/seller?status=invalid');
  const { client } = await activeClient();
  const { error } = await client.rpc('dx_store_seller_apply', { p_store_name: name, p_description: description });
  revalidatePath('/store/seller');
  redirect(error ? '/store/seller?status=apply_failed' : '/store/seller?status=applied');
}

export async function saveSellerProduct(form: FormData) {
  const productRaw = String(form.get('product_id') ?? '').trim();
  const productId = productRaw || null;
  const category = String(form.get('category_slug') ?? '');
  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const type = String(form.get('product_type') ?? '');
  const price = Number(form.get('price_coins'));
  const giftable = String(form.get('giftable') ?? '') === 'true';
  const accent=String(form.get('accent')??'');
  const slot=slots.some(s=>s===type);
  if(title.length<2 || title.length>80 || description.length>800 || category!==categoryFor(type) ||
    (slot && !/^#[a-f0-9]{6}$/i.test(accent)) || !['true','false'].includes(String(form.get('giftable'))))redirect('/store/seller?status=invalid');
  if ((productId && !isCommunityUuid(productId)) || !['profile_frame','profile_theme','sticker_pack','badge','gift'].includes(type) || !Number.isInteger(price) || price < 1 || price > 100000) redirect('/store/seller?status=invalid');
  const { client } = await activeClient();
  // Preserve existing artwork without accepting a path, a design ID or raw metadata from the form.
  let design:string|undefined;
  if(productId){
    const existing=await client.rpc('dx_store_seller_products_list');
    const row=Array.isArray(existing.data) && existing.data.find((p:ArtItem & {product_id:string})=>p.product_id===productId);
    if(existing.error || !row)redirect('/store/seller?status=product_failed');
    if(row.product_type===type)design=artwork(row)?.[0];
  }
  if(!slot && !design)redirect('/store/seller?status=assets');
  const { data:saved, error } = await client.rpc('dx_store_seller_product_save', {
    p_product_id: productId, p_category_slug: category, p_title: title, p_description: description,
    p_type: type, p_price: price, p_giftable: giftable, p_metadata: {...(slot?{accent}:{}),...(design?{design}:{})},
  });
  revalidatePath('/store/seller');
  if(error?.message==='product type is immutable after sale')redirect('/store/seller?status=immutable');
  redirect(error || !isCommunityUuid(saved) ? '/store/seller?status=product_failed' : '/store/seller?status=product_pending');
}

export async function reviewSeller(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  const status = String(form.get('status') ?? '');
  if (!isCommunityUuid(userId) || !['approved','rejected','suspended'].includes(status)) redirect('/studio/store?status=invalid');
  const { client } = await activeClient();
  const { data: admin } = await client.rpc('dx_is_admin');
  if (admin !== true) redirect('/account');
  const { data: updated, error } = await client.rpc('dx_store_admin_seller_review', { p_user_id: userId, p_status: status });
  revalidatePath('/studio/store'); revalidatePath('/store/seller');
  redirect(error || updated !== true ? '/studio/store?status=review_failed' : '/studio/store?status=reviewed');
}

export async function reviewStoreProduct(form: FormData) {
  const productId = String(form.get('product_id') ?? '');
  const decisions = form.getAll('approve');
  const approve = decisions[0];
  if (!isCommunityUuid(productId) || decisions.length !== 1 || (approve !== 'true' && approve !== 'false')) redirect('/studio/store?status=invalid');
  const { client } = await activeClient();
  const { data: admin } = await client.rpc('dx_is_admin');
  if (admin !== true) redirect('/account');
  const { data: updated, error } = await client.rpc('dx_store_admin_product_review', { p_product_id: productId, p_approve: approve === 'true' });
  revalidatePath('/studio/store'); revalidatePath('/store');
  redirect(error || updated !== true ? '/studio/store?status=review_failed' : '/studio/store?status=reviewed');
}

export async function savePlatformProduct(form: FormData) {
  const category = String(form.get('category_slug') ?? '');
  const slug = String(form.get('slug') ?? '').trim();
  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const type = String(form.get('product_type') ?? '');
  const price = Number(form.get('price_coins'));
  const giftable = String(form.get('giftable') ?? '') === 'true';
  const enabled = String(form.get('enabled') ?? '') === 'true';
  if(!slots.some(s=>s===type) || category!==categoryFor(type) || title.length<2 || title.length>80 ||
    description.length>800 || !['enabled','giftable'].every(field=>['true','false'].includes(String(form.get(field)))))redirect('/studio/store?status=invalid');
  if (!/^[a-z0-9-]{3,90}$/.test(slug) || !['profile_frame','profile_theme','sticker_pack','badge','gift'].includes(type) || !Number.isInteger(price) || price < 1 || price > 100000) redirect('/studio/store?status=invalid');
  const { client } = await activeClient();
  const { data: admin } = await client.rpc('dx_is_admin');
  if (admin !== true) redirect('/account');
  const { data:saved, error } = await client.rpc('dx_store_admin_product_save', {
    p_product_id: null, p_category_slug: category, p_slug: slug, p_title: title, p_description: description,
    p_type: type, p_price: price, p_giftable: giftable, p_enabled: enabled,
  });
  revalidatePath('/studio/store'); revalidatePath('/store');
  redirect(error || !isCommunityUuid(saved) ? '/studio/store?status=product_save_failed' : '/studio/store?status=product_saved');
}

export async function saveStorePromotion(form: FormData) {
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const bps = Number(form.get('discount_bps'));
  const maxDiscount = Number(form.get('max_discount_coins'));
  const starts = String(form.get('starts_at') ?? '');
  const ends = String(form.get('ends_at') ?? '');
  const maxUsesRaw = String(form.get('max_redemptions') ?? '').trim();
  const maxUses = maxUsesRaw ? Number(maxUsesRaw) : null;
  const perUser = Number(form.get('per_user_limit'));
  const enabled = String(form.get('enabled') ?? '') === 'true';
  if (!/^[A-Z0-9-]{3,24}$/.test(code) || !Number.isInteger(bps) || !Number.isInteger(maxDiscount) || !Number.isInteger(perUser) || (maxUses !== null && !Number.isInteger(maxUses))) redirect('/studio/store?status=invalid');
  if(bps<1 || bps>5000 || maxDiscount<1 || maxDiscount>100000 || perUser<1 || perUser>20 ||
    (maxUses!==null && (maxUses<1 || maxUses>1000000)) || !['true','false'].includes(String(form.get('enabled'))))redirect('/studio/store?status=invalid');
  const parseVietnamLocal = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? new Date(`${value}:00+07:00`) : new Date(Number.NaN);
  const startsDate = parseVietnamLocal(starts); const endsDate = parseVietnamLocal(ends);
  if (Number.isNaN(startsDate.getTime()) || Number.isNaN(endsDate.getTime()) || endsDate <= startsDate) redirect('/studio/store?status=invalid');
  const { client } = await activeClient();
  const { data: admin } = await client.rpc('dx_is_admin');
  if (admin !== true) redirect('/account');
  const { data:saved,error } = await client.rpc('dx_store_admin_promotion_save', {
    p_code: code, p_discount_bps: bps, p_max_discount: maxDiscount,
    p_starts: startsDate.toISOString(), p_ends: endsDate.toISOString(),
    p_max_redemptions: maxUses, p_per_user: perUser, p_enabled: enabled,
  });
  revalidatePath('/studio/store');
  redirect(error || !isCommunityUuid(saved) ? '/studio/store?status=promotion_failed' : '/studio/store?status=promotion_saved');
}
