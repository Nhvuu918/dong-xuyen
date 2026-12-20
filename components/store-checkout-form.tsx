'use client';

import { useEffect, useRef, useState } from 'react';
import { checkoutStoreCart } from '../app/store/actions';
import { StoreFriendPicker } from './store-friend-picker';
import { SubmitButton } from './submit-button';

const STORAGE_KEY = 'dx:store:checkout:v1';

type PendingCheckout = { key: string; fingerprint: string };
type FriendOption = { user_id: string; display_name: string };

function makeKey() {
  return crypto.randomUUID();
}

function readPending(): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCheckout>;
    if (
      typeof parsed.key === 'string' &&
      /^[0-9a-f-]{36}$/i.test(parsed.key) &&
      typeof parsed.fingerprint === 'string'
    ) {
      return { key: parsed.key, fingerprint: parsed.fingerprint };
    }
  } catch {
    /* Session storage may be unavailable; an in-memory key still works. */
  }
  return null;
}

/**
 * Store cart checkout form with tab-scoped idempotency key persistence and synchronous double-submit lock.
 */
export function StoreCheckoutForm({
  cartProductIds,
  friends,
  listId = 'dx-store-friends',
  status,
}: {
  cartProductIds: string[];
  friends: FriendOption[];
  listId?: string;
  status?: string;
}) {
  const [key, setKey] = useState('');
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const submittingRef = useRef(false);

  const cartSignature = JSON.stringify(cartProductIds);

  useEffect(() => {
    if (status === 'paid' || status === 'key_conflict') {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* optional persistence */
      }
      setKey(makeKey());
      setReady(true);
      return;
    }

    const pending = readPending();
    let reusedKey: string | null = pending?.key ?? null;
    if (pending) {
      try {
        const parsedFp = JSON.parse(pending.fingerprint) as [unknown, unknown, unknown];
        if (JSON.stringify(parsedFp?.[0] ?? []) !== cartSignature) {
          reusedKey = null;
          sessionStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        reusedKey = null;
      }
    }

    setKey(reusedKey ?? makeKey());
    setReady(true);
  }, [status, cartSignature]);

  function rotateIfFingerprintChanged(nextPromo: string, nextRecipient: string) {
    const nextFingerprint = JSON.stringify([cartProductIds, nextPromo.trim(), nextRecipient.trim()]);
    const pending = readPending();
    if (pending && pending.fingerprint !== nextFingerprint && key === pending.key) {
      setKey(makeKey());
    }
  }

  async function submitCheckout(data: FormData) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const currentPromo = String(data.get('promo_code') ?? '').trim();
    const currentRecipient = String(data.get('recipient_id') ?? '').trim();
    const fingerprint = JSON.stringify([cartProductIds, currentPromo, currentRecipient]);
    const pending = readPending();
    const nextKey = pending && pending.fingerprint === fingerprint ? pending.key : makeKey();
    data.set('idempotency_key', nextKey);
    setKey(nextKey);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key: nextKey, fingerprint }));
    } catch {
      /* Server-side uniqueness remains authoritative if storage is unavailable. */
    }
    setSubmitting(true);
    try {
      await checkoutStoreCart(data);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form action={submitCheckout} className="store-checkout">
      <input type="hidden" name="idempotency_key" value={key} readOnly />
      <label>
        Mã khuyến mãi (nếu có)
        <input
          name="promo_code"
          maxLength={24}
          placeholder="Ví dụ: PEAR10"
          value={promoCode}
          onChange={(event) => {
            const next = event.target.value;
            setPromoCode(next);
            rotateIfFingerprintChanged(next, recipientId);
          }}
        />
      </label>
      <StoreFriendPicker
        friends={friends}
        listId={listId}
        value={recipientId}
        onValueChange={(next) => {
          setRecipientId(next);
          rotateIfFingerprintChanged(promoCode, next);
        }}
      />
      {friends.length > 0 && (
        <datalist id={listId}>
          {friends.map((f) => (
            <option key={f.user_id} value={f.user_id} label={f.display_name} />
          ))}
        </datalist>
      )}
      <SubmitButton disabled={!ready || submitting} pendingText="Đang thanh toán…">
        Thanh toán bằng Coin
      </SubmitButton>
      <small>Quà tặng chỉ gửi được cho bạn bè đã chấp nhận kết bạn. Giao dịch vật phẩm số không hỗ trợ hoàn tiền tự động.</small>
    </form>
  );
}
