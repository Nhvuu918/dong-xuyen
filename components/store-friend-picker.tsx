'use client';

import { useState } from 'react';

type FriendOption = { user_id: string; display_name: string };

/**
 * Synced friend selector and recipient UUID field for store gift checkout.
 */
export function StoreFriendPicker({ friends, listId }: { friends: FriendOption[]; listId?: string }) {
  const [recipientId, setRecipientId] = useState('');

  return (
    <div className="dx-field">
      {friends.length > 0 && (
        <label>
          Chọn nhanh bạn bè để tặng
          <select
            aria-label="Chọn bạn bè nhận quà"
            value={friends.some((f) => f.user_id === recipientId) ? recipientId : ''}
            onChange={(event) => setRecipientId(event.target.value)}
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
      <label>
        Tặng cho thành viên (không bắt buộc)
        <input
          name="recipient_id"
          list={friends.length > 0 ? listId : undefined}
          value={recipientId}
          onChange={(event) => setRecipientId(event.target.value)}
          placeholder={friends.length > 0 ? 'Đã chọn bạn bè hoặc nhập UUID' : 'ID thành viên đã kết bạn'}
        />
      </label>
    </div>
  );
}
