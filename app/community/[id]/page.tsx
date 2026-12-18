import { authClient } from '../../../lib/auth';
import { redirect, notFound } from 'next/navigation';
import CommunityChat from '../../../components/community-chat';
import PresenceHeartbeat from '../../../components/presence-heartbeat';
import { addGroupMember, leaveConversation, reportCommunityItem, updateGroupDetails, setConversationNotifications } from '../actions';
import { isCommunityUuid, normalizeMemberSearch } from '../../../lib/community-security';

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ status?: string; q?: string }>;
export default async function ConversationPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { id } = await params;
  if (!isCommunityUuid(id)) notFound();
  const client = await authClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const [conversations, messages, members, membershipSettings] = await Promise.all([
    client.rpc('dx_list_conversations'),
    client.rpc('dx_list_messages', { p_conversation_id: id, p_before: null, p_limit: 80 }),
    client.rpc('dx_list_conversation_members', { p_conversation_id: id }),
    client.from('dx_conversation_members').select('notifications_enabled').eq('conversation_id',id).eq('user_id',user.id).maybeSingle()
  ]);
  if (conversations.error || messages.error || members.error) notFound();
  const conversation = (conversations.data ?? []).find((c: any) => c.conversation_id === id);
  if (!conversation) notFound();
  const rawQuery = (await searchParams).q ?? '';
  const query = normalizeMemberSearch(rawQuery) ?? '';
  const search = conversation.kind === 'group' && query ? await client.rpc('dx_search_members', { p_query: query, p_limit: 10 }) : { data: [], error: null };
  const memberIds = new Set((members.data ?? []).map((m: any) => m.user_id));
  const currentMembership = (members.data ?? []).find((m: any) => m.user_id === user.id);
  const canManageGroup = conversation.kind === 'group' && ['owner','admin'].includes(currentMembership?.role ?? '');
  const memberRows = (members.data ?? []).map((m: any) => ({ ...m, avatar_url: m.avatar_path ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl : null }));
  const searchRows = (search.data ?? []).map((m: any) => ({ ...m, avatar_url: m.avatar_path ? client.storage.from('dx-member-media').getPublicUrl(m.avatar_path).data.publicUrl : null }));
  return <main>
    <PresenceHeartbeat/>
    <nav className="community-nav"><a href="/community">← Cộng đồng</a><a href="/games">Trò chơi</a><a href="/notifications">Thông báo</a><a href="/account">Tài khoản</a></nav>
    <section className="conversation-heading"><div><p className="eyebrow">东川 · MESSAGING</p><h1>{conversation.title}</h1><p>{conversation.description || (conversation.kind === 'system' ? 'Không gian chung dành cho tất cả thành viên.' : 'Cuộc trò chuyện riêng tư trong Đông Xuyên.')}</p></div>
      {conversation.kind !== 'system' && <form action={leaveConversation}><input type="hidden" name="conversation_id" value={id}/><button className="button-subtle" type="submit">Rời cuộc trò chuyện</button></form>}
    </section>
    {(await searchParams).status === 'invited' && <p role="status">Đã thêm thành viên vào nhóm.</p>}
    {(await searchParams).status === 'send_failed' && <p role="alert">Không gửi được tin nhắn. Có thể thành viên đã rời cuộc trò chuyện hoặc chặn liên lạc.</p>}
    {(await searchParams).status === 'leave_failed' && <p role="alert">Không thể rời cuộc trò chuyện này.</p>}
    {(await searchParams).status === 'invite_failed' && <p role="alert">Không thể thêm thành viên. Hãy kiểm tra quyền và trạng thái chặn.</p>}
    {['group_updated','member_removed','notification_saved','role_saved'].includes((await searchParams).status??'') && <p role="status">Đã cập nhật cuộc trò chuyện.</p>}
    {['edit_failed','delete_failed','remove_failed','group_update_failed','notification_failed','role_failed'].includes((await searchParams).status??'') && <p role="alert">Không thể thực hiện thao tác. Có thể quyền hoặc trạng thái cuộc trò chuyện đã thay đổi.</p>}
    {(await searchParams).status==='transferred' && <p role="status">Đã bàn giao quyền chủ nhóm. Bạn vẫn là quản trị viên nhóm.</p>}
    {(await searchParams).status==='transfer_failed' && <p role="alert">Không thể bàn giao. Hãy kiểm tra lại quyền và thành viên nhận bàn giao.</p>}
    <CommunityChat key={user.id + id} conversationId={id} currentUserId={user.id} initialMessages={(messages.data ?? []) as any} members={memberRows as any} kind={conversation.kind}/>
    <section className="panel group-management"><h2>Cài đặt cuộc trò chuyện</h2><form action={setConversationNotifications} className="inline-setting"><input type="hidden" name="conversation_id" value={id}/><input type="hidden" name="enabled" value={membershipSettings.data?.notifications_enabled===false?'true':'false'}/><span>{membershipSettings.data?.notifications_enabled===false?'Thông báo đang tắt':'Thông báo đang bật'}</span><button className="button-subtle">{membershipSettings.data?.notifications_enabled===false?'Bật thông báo':'Tắt thông báo'}</button></form></section>
    {canManageGroup && <section className="panel group-management"><h2>Quản lý nhóm</h2><form action={updateGroupDetails} className="community-form"><input type="hidden" name="conversation_id" value={id}/><label>Tên nhóm<input name="title" required minLength={2} maxLength={80} defaultValue={conversation.title}/></label><label>Mô tả<textarea name="description" maxLength={500} defaultValue={conversation.description}/></label><button type="submit">Lưu thông tin nhóm</button></form><h3>Thêm thành viên</h3><form action={`/community/${id}`} method="get" className="community-search"><input name="q" minLength={2} maxLength={80} defaultValue={query} placeholder="Tìm thành viên để thêm"/><button type="submit">Tìm</button></form>
      {searchRows.filter((m: any) => !memberIds.has(m.user_id)).map((m: any) => <div className="member-result" key={m.user_id}>{m.avatar_url ? <img className="member-result-avatar" src={m.avatar_url} alt=""/> : <span className="member-avatar">{m.display_name.slice(0,1)}</span>}<strong><a href={`/members/${m.user_id}`}>{m.display_name}</a></strong><form action={addGroupMember}><input type="hidden" name="conversation_id" value={id}/><input type="hidden" name="user_id" value={m.user_id}/><button>Thêm vào nhóm</button></form></div>)}
    </section>}
    {conversation.kind !== 'system' && <section className="panel report-panel"><h2>Báo cáo cuộc trò chuyện</h2><form action={reportCommunityItem} className="community-form"><input type="hidden" name="target_type" value="conversation"/><input type="hidden" name="target_id" value={id}/><label>Lý do<select name="reason"><option>Spam</option><option>Quấy rối</option><option>Nội dung không phù hợp</option><option>Giả mạo</option><option>Khác</option></select></label><label>Chi tiết<textarea name="details" maxLength={1000}/></label><button className="button-subtle">Gửi báo cáo</button></form></section>}
  </main>;
}
