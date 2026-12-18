import CommunitySync from '../../components/community-sync';
import { authClient } from '../../lib/auth';
import { redirect } from 'next/navigation';
import { createGroup, startDirect, sendFriendRequest, respondFriendRequest, removeFriend, unblockMember } from './actions';
import PresenceHeartbeat from '../../components/presence-heartbeat';

type SearchParams = Promise<{ q?: string; status?: string }>;
export default async function CommunityPage({ searchParams }: { searchParams: SearchParams }) {
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const params = await searchParams;
  const [conversations, friends, requests, blocked] = await Promise.all([
    client.rpc('dx_list_conversations'), client.rpc('dx_list_friends'),
    client.rpc('dx_list_friend_requests'), client.rpc('dx_list_blocked_users')
  ]);
  await client.rpc('dx_touch_presence');
  const query = (params.q ?? '').trim();
  const search = query.length >= 2 ? await client.rpc('dx_search_members', { p_query: query, p_limit: 20 }) : { data: [], error: null };
  const searchRows = (search.data ?? []).map((m: any) => ({ ...m, avatar_url: m.avatar_path ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl : null }));
  const friendRows = (friends.data ?? []).map((f: any) => ({ ...f, avatar_url: f.avatar_path ? client.storage.from('dx-member-media').getPublicUrl(f.avatar_path).data.publicUrl : null }));
  const statusText: Record<string, string> = {
    place_shared: 'Đã chia sẻ địa điểm vào cuộc trò chuyện.', friend_sent: 'Đã gửi lời mời kết bạn.', friend_failed: 'Không thể cập nhật kết bạn.',
    friend_accepted: 'Đã chấp nhận lời mời kết bạn.', friend_rejected: 'Đã từ chối lời mời kết bạn.',
    unfriended: 'Đã cập nhật danh sách bạn bè.', unfriend_failed: 'Không thể hủy kết bạn hoặc lời mời.',
    group_failed: 'Không thể tạo nhóm.', invalid: 'Thông tin chưa hợp lệ.', unavailable: 'Không thể bắt đầu cuộc trò chuyện với thành viên này.',
    blocked: 'Đã chặn thành viên.', block_failed: 'Không thể chặn thành viên.',
    unblocked: 'Đã bỏ chặn thành viên.', unblock_failed: 'Không thể bỏ chặn thành viên.',
    reported: 'Đã gửi báo cáo cho quản trị viên.', report_failed: 'Không thể gửi báo cáo.'
  };
  const pending = requests.data ?? [];
  const blockedRows = blocked.data ?? [];
  return <main>
    <PresenceHeartbeat/>
    <CommunitySync userId={user.id}/>
    <nav className="community-nav"><a href="/">Đông Xuyên • 东川</a><a href={'/members/'+user.id}>Tường nhà</a><a href="/map">Bản đồ</a><a href="/games">Trò chơi</a><a href="/store">Cửa hàng</a><a href="/notifications">Thông báo</a><a href="/account">Tài khoản</a></nav>
    <section className="community-heading"><p className="eyebrow">东川 · COMMUNITY</p><h1>Cộng đồng Đông Xuyên</h1><p>Kết nối, trò chuyện và cùng khám phá.</p></section>
    {params.status && statusText[params.status] && <p role="status" className="community-status">{statusText[params.status]}</p>}
    <div className="community-layout">
      <section className="panel">
        <div className="section-heading"><div><h2>Cuộc trò chuyện</h2><p>Nhóm chung, nhóm riêng và tin nhắn cá nhân.</p></div></div>
        {conversations.error ? <p role="alert">Chưa tải được danh sách cuộc trò chuyện.</p> : <div className="conversation-list">
          {(conversations.data ?? []).map((c: any) => <a className="conversation-row" href={`/community/${c.conversation_id}`} key={c.conversation_id}>
            <span className="conversation-avatar">{c.kind === 'system' ? '梨' : c.kind === 'group' ? '群' : '友'}</span>
            <span className="conversation-copy"><strong>{c.title}</strong><small>{c.last_message_preview || c.description || (c.kind === 'system' ? 'Không gian chung của thành viên' : 'Chưa có tin nhắn')}</small></span>
            <span className="conversation-meta">{Number(c.unread_count) > 0 ? <b>{c.unread_count}</b> : null}<small>{c.member_count} thành viên</small></span>
          </a>)}
          {!conversations.data?.length && <p>Chưa có cuộc trò chuyện nào.</p>}
        </div>}
      </section>
      <aside className="community-side">
        <section className="panel"><h2>Tạo nhóm riêng</h2><form action={createGroup} className="community-form">
          <label>Tên nhóm<input name="title" minLength={2} maxLength={80} required placeholder="Ví dụ: Hội bạn thân"/></label>
          <label>Mô tả<textarea name="description" maxLength={500} placeholder="Giới thiệu về nhóm"/></label>
          <button type="submit">Tạo nhóm</button>
        </form></section>
        <section className="panel"><h2>Tìm thành viên</h2><form action="/community" method="get" className="community-search">
          <input name="q" minLength={2} maxLength={80} defaultValue={query} placeholder="Nhập tên thành viên" aria-label="Tìm thành viên"/><button type="submit">Tìm</button>
        </form>
        {search.error && <p role="alert">Không thể tìm thành viên.</p>}
        {searchRows.map((m: any) => <div className="member-result" key={m.user_id}>
          {m.avatar_url ? <img className="member-result-avatar" src={m.avatar_url} alt=""/> : <span className="member-avatar">{m.display_name.slice(0,1)}</span>}<div className="member-result-copy"><strong><a href={`/members/${m.user_id}`}>{m.display_name}</a></strong><small>{m.quote || 'Thành viên Đông Xuyên'}</small></div>
          <form action={startDirect}><input type="hidden" name="user_id" value={m.user_id}/><button aria-label={`Nhắn tin ${m.display_name}`}>Nhắn tin</button></form>
          {m.friend_status === 'none' || m.friend_status === 'rejected' ? <form action={sendFriendRequest}><input type="hidden" name="user_id" value={m.user_id}/><button className="button-subtle">Kết bạn</button></form> : <small>{m.friend_status === 'accepted' ? 'Bạn bè' : 'Đã gửi lời mời'}</small>}
        </div>)}
        {query.length >= 2 && !search.data?.length && !search.error && <p>Không tìm thấy thành viên phù hợp.</p>}
        </section>
        <section className="panel"><h2>Bạn bè</h2>{friends.error ? <p>Chưa tải được danh sách bạn bè.</p> : friendRows.map((f: any) => <div className="friend-row" key={f.user_id}>{f.avatar_url ? <img className="member-result-avatar" src={f.avatar_url} alt=""/> : <span className="member-avatar">{f.display_name.slice(0,1)}</span>}<span><a href={`/members/${f.user_id}`}>{f.display_name}</a></span><form action={startDirect}><input type="hidden" name="user_id" value={f.user_id}/><button className="button-subtle">Nhắn tin</button></form><form action={removeFriend}><input type="hidden" name="user_id" value={f.user_id}/><button className="button-subtle">Hủy kết bạn</button></form></div>)}{!friends.data?.length && <p className="muted">Danh sách bạn bè đang trống.</p>}</section>
        {pending.length > 0 && <section className="panel"><h2>Lời mời kết bạn</h2>{pending.map((n: any) => <div className="friend-row" key={n.requester_id}><a href={`/members/${n.requester_id}`}>{n.display_name}</a><form action={respondFriendRequest}><input type="hidden" name="user_id" value={n.requester_id}/><input type="hidden" name="accept" value="true"/><button>Chấp nhận</button></form><form action={respondFriendRequest}><input type="hidden" name="user_id" value={n.requester_id}/><input type="hidden" name="accept" value="false"/><button className="button-subtle">Từ chối</button></form></div>)}</section>}
        {blockedRows.length > 0 && <section className="panel"><h2>Đã chặn</h2>{blockedRows.map((b: any) => <div className="friend-row" key={b.user_id}><span>{b.display_name}</span><form action={unblockMember}><input type="hidden" name="user_id" value={b.user_id}/><button className="button-subtle">Bỏ chặn</button></form></div>)}</section>}
      </aside>
    </div>
  </main>;
}
