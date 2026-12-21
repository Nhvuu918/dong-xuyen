'use client';

import { useState } from 'react';

type FriendOption = { user_id: string; display_name: string };

/**
 * Synced friend selector and recipient account ID field for store gift checkout.
 */
export function StoreFriendPicker({
  friends,
  listId,
  value,
  onValueChange,
}: {
  friends: FriendOption[];
  listId?: string;
  value?: string;
  onValueChange?: (next: string) => void;
}) {
  const [internalRecipientId, setInternalRecipientId] = useState('');
  const recipientId = value !== undefined ? value : internalRecipientId;

  function updateRecipient(next: string) {
    if (onValueChange) {
      onValueChange(next);
    } else {
      setInternalRecipientId(next);
    }
  }

  return (
    <div className="dx-field">
      {friends.length > 0 && (
        <label>
          Chọn nhanh bạn bè để tặng
          <select
            aria-label="Chọn bạn bè nhận quà"
            value={friends.some((f) => f.user_id === recipientId) ? recipientId : ''}
            onChange={(event) => updateRecipient(event.target.value)}
          >
            <option value="">Không tặng / tự nhập mã thành viên</option>
            {friends.map((friend) => (
              <option key={friend.user_id} value={friend.user_id}>
                {friend.display_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {friends.length>0 && listId && <datalist id={listId}>{friends.map(friend=>
        <option key={friend.user_id} value={friend.user_id}>{friend.display_name}</option>)}</datalist>}
      <label>
        Mã tài khoản người nhận (không bắt buộc)
        <input
          name="recipient_id"
          list={friends.length > 0 ? listId : undefined}
          value={recipientId}
          onChange={(event) => updateRecipient(event.target.value)}
          placeholder={friends.length > 0 ? 'Chọn bạn bè hoặc nhập mã tài khoản người nhận' : 'Mã tài khoản người nhận đã kết bạn'}
        />
      </label>
    </div>
  );
}
