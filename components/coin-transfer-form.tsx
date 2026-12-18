"use client";

import { useEffect, useState } from 'react';
import { sendStoreCoins } from '../app/store/actions';
import { SubmitButton } from './submit-button';

const STORAGE_KEY = 'dx:coin-transfer:pending:v1';

type PendingTransfer = { key: string; fingerprint: string };
type FriendOption = { user_id: string; display_name: string };

function makeKey() {
  return crypto.randomUUID();
}

function readPending(): PendingTransfer | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingTransfer>;
    if (
      typeof parsed.key === 'string' &&
      /^[0-9a-f-]{36}$/i.test(parsed.key) &&
      typeof parsed.fingerprint === 'string'
    )
      return { key: parsed.key, fingerprint: parsed.fingerprint };
  } catch {
    /* Session storage may be unavailable; a fresh in-memory key still works. */
  }
  return null;
}

export default function CoinTransferForm({
  result,
  friends = [],
  initialRecipient = '',
}: {
  result?: string;
  friends?: FriendOption[];
  initialRecipient?: string;
}) {
  const [key, setKey] = useState('');
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [recipientId, setRecipientId] = useState(initialRecipient);

  useEffect(() => {
    setRecipientId(initialRecipient);
  }, [initialRecipient]);

  useEffect(() => {
    const pending = result === 'sent' ? null : readPending();
    if (result === 'sent') {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* optional persistence */
      }
    }
    const next = pending?.key ?? makeKey();
    setKey(next);
    setReady(true);
  }, [result]);

  async function submitTransfer(data: FormData) {
    const fingerprint = JSON.stringify([
      String(data.get('recipient_id') ?? '').trim(),
      String(data.get('amount') ?? '').trim(),
      String(data.get('note') ?? '').trim(),
    ]);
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
      await sendStoreCoins(data);
    } finally {
      setSubmitting(false);
    }
  }

  const matchedFriendValue = friends.some((f) => f.user_id === recipientId) ? recipientId : '';

  return (
    <form action={submitTransfer} className="store-checkout">
      <input type="hidden" name="idempotency_key" value={key} readOnly />
      {friends.length > 0 && (
        <label>
          Chọn nhanh bạn bè
          <select
            aria-label="Chọn bạn bè nhận Coin"
            value={matchedFriendValue}
            onChange={(e) => {
              if (e.target.value) setRecipientId(e.target.value);
            }}
          >
            <option value="">-- Chọn từ danh sách bạn bè --</option>
            {friends.map((friend) => (
              <option key={friend.user_id} value={friend.user_id}>
                {friend.display_name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Người nhận
        <input
          name="recipient_id"
          required
          value={recipientId}
          onChange={(e) => setRecipientId(e.target.value)}
          list={friends.length > 0 ? 'dx-coin-friends' : undefined}
          placeholder={friends.length > 0 ? 'Chọn bạn bè hoặc nhập UUID' : 'UUID thành viên'}
        />
      </label>
      {friends.length > 0 && (
        <datalist id="dx-coin-friends">
          {friends.map((friend) => (
            <option key={friend.user_id} value={friend.user_id} label={friend.display_name} />
          ))}
        </datalist>
      )}
      <label>
        Số Coin
        <input name="amount" type="number" min="1" max="100" required />
      </label>
      <label>
        Lời nhắn
        <input name="note" maxLength={120} placeholder="Gửi bạn một chút may mắn" />
      </label>
      <SubmitButton disabled={!ready || submitting} pendingText="Đang gửi…">
        Gửi Coin
      </SubmitButton>
      <small>Mã giao dịch được giữ trong tab để có thể thử lại an toàn nếu kết nối gián đoạn.</small>
    </form>
  );
}
