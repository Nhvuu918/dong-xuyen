'use client';
import Link from 'next/link';
import { AvatarImage } from './avatar-image';
import { SubmitButton } from './submit-button';
import type { Room, Member } from '../lib/chat-state';
import {
  addGroupMember,
  leaveConversation,
  reportCommunityItem,
  updateGroupDetails,
  setConversationNotifications,
} from '../app/community/actions';

export type SearchData = {
  trimmedRawQuery: string;
  query: string;
  error: boolean;
  rows: Pick<Member, 'user_id' | 'avatar_url' | 'display_name'>[];
};
export default function ChatOptions({
  conversation,
  enabled,
  canManageGroup,
  members,
  search,
}: {
  conversation: Room;
  enabled: boolean | null;
  canManageGroup: boolean;
  members: Member[];
  search: SearchData;
}) {
  const id = conversation.conversation_id;
  const { trimmedRawQuery, query, rows: searchRows } = search;
  const addableSearchRows = searchRows.filter((p) => !members.some((m) => m.user_id === p.user_id));
  return (
    <>
      <p>{conversation.description}</p>
      <p>
        <Link href="/notifications/settings">Tùy chọn thông báo</Link>
      </p>
      {conversation.other_user_id && (
        <Link href={'/members/' + conversation.other_user_id}>Hồ sơ, chặn và báo cáo</Link>
      )}
      {conversation.kind !== 'system' && (
        <details className="dx-inline-confirm">
          <summary className="button-subtle">Rời cuộc trò chuyện</summary>
          <form action={leaveConversation}>
            <input type="hidden" name="conversation_id" value={id} />
            <SubmitButton className="button-subtle" pendingText="Đang rời…">
              Xác nhận rời
            </SubmitButton>
          </form>
        </details>
      )}
      <section className="panel group-management">
        <h2>Cài đặt cuộc trò chuyện</h2>
        {enabled === null ? (
          <p role="alert" className="dx-status-banner is-error">
            Không tải được cài đặt thông báo của cuộc trò chuyện.
          </p>
        ) : (
          <form action={setConversationNotifications} className="inline-setting">
            <input type="hidden" name="conversation_id" value={id} />
            <input type="hidden" name="enabled" value={enabled === false ? 'true' : 'false'} />
            <span>{enabled === false ? 'Thông báo đang tắt' : 'Thông báo đang bật'}</span>
            <SubmitButton className="button-subtle" pendingText="Đang lưu…">
              {enabled === false ? 'Bật thông báo' : 'Tắt thông báo'}
            </SubmitButton>
          </form>
        )}
      </section>
      {canManageGroup && (
        <section className="panel group-management">
          <h2>Quản lý nhóm</h2>
          <form action={updateGroupDetails} className="community-form">
            <input type="hidden" name="conversation_id" value={id} />
            <label>
              Tên nhóm
              <input name="title" required minLength={2} maxLength={80} defaultValue={conversation.title} />
            </label>
            <label>
              Mô tả
              <textarea name="description" maxLength={500} defaultValue={conversation.description ?? ''} />
            </label>
            <SubmitButton pendingText="Đang lưu…">Lưu thông tin nhóm</SubmitButton>
          </form>
          <h3>Thêm thành viên</h3>
          <form action={`/community/${id}`} method="get" className="community-search">
            <input
              name="q"
              minLength={2}
              maxLength={80}
              defaultValue={trimmedRawQuery}
              placeholder="Tìm thành viên để thêm"
              aria-label="Tìm thành viên để thêm vào nhóm"
            />
            <SubmitButton pendingText="Đang tìm…">Tìm</SubmitButton>
            {trimmedRawQuery.length > 0 && (
              <Link className="button-subtle" href={`/community/${id}`}>
                Xóa tìm kiếm
              </Link>
            )}
          </form>
          {trimmedRawQuery.length > 0 && !query && (
            <p className="muted" role="status">
              Vui lòng nhập ít nhất 2 ký tự để tìm thành viên.
            </p>
          )}
          {search.error && (
            <p role="alert" className="dx-status-banner is-error">
              Không thể tìm thành viên. Vui lòng thử lại.
            </p>
          )}
          {addableSearchRows.map((m) => (
            <div className="member-result" key={m.user_id}>
              <AvatarImage
                src={m.avatar_url}
                alt={m.display_name}
                fallbackText={[...(m.display_name?.trim() || '梨')][0]?.toLocaleUpperCase('vi') || '梨'}
                className="member-result-avatar"
                fallbackClassName="member-avatar"
                width={40}
                height={40}
              />
              <strong>
                <Link href={`/members/${m.user_id}`}>{m.display_name}</Link>
              </strong>
              <form action={addGroupMember}>
                <input type="hidden" name="conversation_id" value={id} />
                <input type="hidden" name="user_id" value={m.user_id} />
                <SubmitButton pendingText="Đang thêm…">Thêm vào nhóm</SubmitButton>
              </form>
            </div>
          ))}
          {query && !search.error && addableSearchRows.length === 0 && (
            <p className="muted">
              {searchRows.length > 0
                ? 'Thành viên phù hợp đều đã có trong nhóm.'
                : 'Không tìm thấy thành viên phù hợp.'}
            </p>
          )}
        </section>
      )}
      {conversation.kind !== 'system' && (
        <section className="panel report-panel">
          <h2>Báo cáo cuộc trò chuyện</h2>
          <form action={reportCommunityItem} className="community-form">
            <input type="hidden" name="target_type" value="conversation" />
            <input type="hidden" name="target_id" value={id} />
            <label>
              Lý do
              <select name="reason">
                <option>Spam</option>
                <option>Quấy rối</option>
                <option>Nội dung không phù hợp</option>
                <option>Giả mạo</option>
                <option>Khác</option>
              </select>
            </label>
            <label>
              Chi tiết
              <textarea name="details" maxLength={1000} />
            </label>
            <SubmitButton className="button-subtle" pendingText="Đang gửi…">
              Gửi báo cáo
            </SubmitButton>
          </form>
        </section>
      )}
    </>
  );
}
