'use server';
import {authFetch} from '../../lib/session-access';
import { available, type Room } from '../../lib/chat-state';
import { historyPage, type ChatMessage } from '../../lib/chat-display';
import { authClient } from '../../lib/auth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { communityReportPath, isCommunityUuid, normalizeCommunityMessage } from '../../lib/community-security';

async function activeClient() {
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  return { client, user };
}

export async function startDirect(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(userId)) redirect('/community?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_start_direct', { p_other_user: userId });
  if (error || !data) redirect('/community?status=unavailable');
  revalidatePath('/community');
  redirect(`/community/${data}`);
}

export async function createGroup(form: FormData) {
  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  if (title.length < 2 || title.length > 80 || description.length > 500) redirect('/community?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_create_group', { p_title: title, p_description: description, p_member_ids: [] });
  if (error || !data) redirect('/community?status=group_failed');
  revalidatePath('/community');
  redirect(`/community/${data}`);
}

export async function addGroupMember(form: FormData) {
  const conversationId = String(form.get('conversation_id') ?? '');
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(conversationId) || !isCommunityUuid(userId)) redirect('/community?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_add_group_member', { p_conversation_id: conversationId, p_user_id: userId });
  if (error || data !== true) redirect(`/community/${conversationId}?status=invite_failed`);
  revalidatePath(`/community/${conversationId}`);
  redirect(`/community/${conversationId}?status=invited`);
}

// Caller identity is checked again on every mutation, including after a tab
// resumes with cookies for another account. RPCs still perform authorization.
async function chatClient(viewer:unknown,room:string) {
  if(!isCommunityUuid(viewer) || !isCommunityUuid(room))return null;
  const client=await authClient(true,authFetch(AbortSignal.timeout(9500)));
  const {data:{user},error}=await client.auth.getUser();
  if(error || !user?.email_confirmed_at || user.id!==viewer)return null;
  const session=await client.rpc('dx_session_active');
  if(session.error || session.data!==true)return null;
  const list=await client.rpc('dx_list_conversations');
  if(list.error || !Array.isArray(list.data) || !list.data.some((r:Room)=>r.conversation_id===room && available(r)))return null;
  return client;
}

type Receipt={ok:true;row:ChatMessage}|{ok:false;message:string;missing?:boolean};
const unknownSend={ok:false as const,message:'Chưa xác nhận được kết quả. Bản nháp vẫn được giữ. Thử lại sẽ dùng cùng mã gửi.'};
async function receipt(client:Awaited<ReturnType<typeof authClient>>,viewer:string,room:string,key:string,
  body:string,reply:string|null,expected?:string):Promise<Receipt>{
  const {data,error}=await client.from('dx_messages')
    .select('id,conversation_id,sender_id,client_message_id,body,reply_to,created_at,edited_at,deleted_at')
    .eq('conversation_id',room).eq('sender_id',viewer).eq('client_message_id',key).maybeSingle();
  if(!error && !data)return {...unknownSend,missing:true};
  if(error || !data || !isCommunityUuid(data.id) || data.deleted_at || data.sender_id!==viewer ||
    data.conversation_id!==room || data.client_message_id!==key || (expected && data.id!==expected) ||
    data.body!==body || data.reply_to!==reply || !Number.isFinite(Date.parse(data.created_at)))return unknownSend;
  return {ok:true,row:{id:data.id,sender_id:viewer,sender_name:'Bạn',body,reply_to:reply,
    created_at:data.created_at,edited_at:data.edited_at,deleted_at:null}};
}

export async function sendMessage(form: FormData, checkOnly=false):Promise<Receipt> {
  const conversationId = String(form.get('conversation_id') ?? '');
  const viewer=String(form.get('viewer')??'');
  const replyTo = form.get('reply_to') || null;
  const clientMessageId = String(form.get('client_message_id') ?? '');
  const body = normalizeCommunityMessage(form.get('body'));
  if (!isCommunityUuid(conversationId) || !body
    || (replyTo !== null && !isCommunityUuid(replyTo))
    || !isCommunityUuid(clientMessageId) || typeof checkOnly!=='boolean') {
    return { ok: false, message: 'Vui lòng kiểm tra nội dung tin nhắn.' };
  }
  const client=await chatClient(viewer,conversationId);
  if(!client)return {ok:false,message:'Không xác nhận được quyền gửi. Kiểm tra kết nối và phiên đăng nhập.'};
  const lookup=(expected?:string)=>receipt(client,viewer,conversationId,clientMessageId,body,replyTo,expected);
  if(checkOnly)return lookup();
  const { data, error } = await client.rpc('dx_send_message_idempotent', {
    p_conversation_id: conversationId,
    p_body: body,
    p_reply_to: replyTo,
    p_client_message_id: clientMessageId,
  });
  if(error || !isCommunityUuid(data)){
    const previous=await lookup();
    if(previous.ok)return previous;
    if(error?.code==='42501')return {ok:false,message:'Bạn không thể gửi vào phòng này. Kiểm tra tư cách thành viên và chặn liên lạc.'};
    if(error?.code==='54000')return {ok:false,message:'Bạn gửi quá nhanh. Hãy đợi một chút rồi thử lại.'};
    return unknownSend;
  }
  return lookup(data);
}

export async function sendFriendRequest(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(userId)) redirect('/community?status=invalid');
  const returnTo = String(form.get('return_to') ?? '') === `/members/${userId}` ? `/members/${userId}` : '/community';
  const { client } = await activeClient();
  const { error } = await client.rpc('dx_send_friend_request', { p_other_user: userId });
  revalidatePath('/community');
  revalidatePath(`/members/${userId}`);
  redirect(`${returnTo}?status=${error ? 'friend_failed' : 'friend_sent'}`);
}

export async function respondFriendRequest(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  const accept = String(form.get('accept') ?? '') === 'true';
  if (!isCommunityUuid(userId)) redirect('/community?status=invalid');
  const returnTo = String(form.get('return_to') ?? '') === `/members/${userId}` ? `/members/${userId}` : '/community';
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_respond_friend_request', { p_other_user: userId, p_accept: accept });
  revalidatePath('/community');
  revalidatePath(`/members/${userId}`);
  if (error || data !== true) redirect(`${returnTo}?status=friend_failed`);
  redirect(`${returnTo}?status=${accept ? 'friend_accepted' : 'friend_rejected'}`);
}

export async function removeFriend(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(userId)) redirect('/community?status=invalid');
  const returnTo = String(form.get('return_to') ?? '') === `/members/${userId}` ? `/members/${userId}` : '/community';
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_remove_friendship', { p_other_user: userId });
  revalidatePath('/community');
  revalidatePath(`/members/${userId}`);
  redirect(`${returnTo}?status=${error || data !== true ? 'unfriend_failed' : 'unfriended'}`);
}

export async function leaveConversation(form: FormData) {
  const conversationId = String(form.get('conversation_id') ?? '');
  if (!isCommunityUuid(conversationId)) redirect('/community');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_leave_conversation', { p_conversation_id: conversationId });
  if (error || data !== true) redirect(`/community/${conversationId}?status=leave_failed`);
  revalidatePath('/community');
  redirect('/community');
}

export async function blockMember(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(userId)) redirect('/community');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_block_user', { p_other_user: userId });
  if (error || data !== true) redirect('/community?status=block_failed');
  revalidatePath('/community');
  revalidatePath(`/members/${userId}`);
  redirect('/community?status=blocked');
}

export async function unblockMember(form: FormData) {
  const userId = String(form.get('user_id') ?? '');
  if (!isCommunityUuid(userId)) redirect('/community?status=invalid');
  const { client } = await activeClient();
  const { data, error } = await client.rpc('dx_unblock_user', { p_other_user: userId });
  revalidatePath('/community');
  revalidatePath(`/members/${userId}`);
  redirect(`/community?status=${error || data !== true ? 'unblock_failed' : 'unblocked'}`);
}

export async function reportCommunityItem(form: FormData) {
  const targetType = String(form.get('target_type') ?? '');
  const targetId = String(form.get('target_id') ?? '');
  const reason = String(form.get('reason') ?? '');
  const details = String(form.get('details') ?? '');
  if (!['user', 'message', 'conversation'].includes(targetType) || !isCommunityUuid(targetId)) redirect('/community?status=invalid');
  const { client } = await activeClient();
  const room = targetType === 'message'
    ? (await client.from('dx_messages').select('conversation_id').eq('id', targetId).maybeSingle()).data?.conversation_id
    : undefined;
  const returnTo = communityReportPath(targetType, targetId, form.get('return_to'), room);
  const { error } = await client.rpc('dx_report_community_item', { p_target_type: targetType, p_target_id: targetId, p_reason: reason, p_details: details });
  if (error) redirect(`${returnTo}?status=report_failed`);
  redirect(`${returnTo}?status=reported`);
}

async function changeMessage(form:FormData,remove:boolean) {
  const conversationId=String(form.get('conversation_id')??''),messageId=String(form.get('message_id')??'');
  const viewer=String(form.get('viewer')??'');
  const body=normalizeCommunityMessage(form.get('body'));
  if(!isCommunityUuid(messageId) || (!remove && !body))return false;
  const client=await chatClient(viewer,conversationId);
  if(!client)return false;
  const current=await client.from('dx_messages').select('id').eq('id',messageId)
    .eq('conversation_id',conversationId).eq('sender_id',viewer).maybeSingle();
  if(current.error || current.data?.id!==messageId)return false;
  const result=remove ? await client.rpc('dx_delete_message',{p_message_id:messageId}) :
    await client.rpc('dx_edit_message',{p_message_id:messageId,p_body:body});
  return !result.error && result.data===true;
}
export async function editMessage(form:FormData){return changeMessage(form,false)}
export async function deleteMessage(form:FormData){return changeMessage(form,true)}

export async function removeGroupMember(form: FormData) {
  const conversationId=String(form.get('conversation_id')??''), userId=String(form.get('user_id')??'');
  if(!isCommunityUuid(conversationId)||!isCommunityUuid(userId)) redirect('/community');
  const {client}=await activeClient(); const { data, error }=await client.rpc('dx_remove_group_member',{p_conversation_id:conversationId,p_user_id:userId});
  if (error || data !== true) redirect(`/community/${conversationId}?status=remove_failed`);
  revalidatePath(`/community/${conversationId}`); redirect(`/community/${conversationId}?status=member_removed`);
}

export async function updateGroupDetails(form: FormData) {
  const conversationId=String(form.get('conversation_id')??''), title=String(form.get('title')??'').trim(), description=String(form.get('description')??'');
  if(!isCommunityUuid(conversationId)||title.length<2||title.length>80||description.length>500) redirect('/community?status=invalid');
  const {client}=await activeClient(); const { data, error }=await client.rpc('dx_update_group_details',{p_conversation_id:conversationId,p_title:title,p_description:description});
  if (error || data !== true) redirect(`/community/${conversationId}?status=group_update_failed`);
  revalidatePath(`/community/${conversationId}`); revalidatePath('/community'); redirect(`/community/${conversationId}?status=group_updated`);
}

export async function setConversationNotifications(form: FormData) {
  const conversationId=String(form.get('conversation_id')??''), enabled=String(form.get('enabled')??'')==='true';
  if(!isCommunityUuid(conversationId)) redirect('/community');
  const {client}=await activeClient(); const { data, error }=await client.rpc('dx_set_conversation_notifications',{p_conversation_id:conversationId,p_enabled:enabled});
  if (error || data !== true) redirect(`/community/${conversationId}?status=notification_failed`);
  revalidatePath(`/community/${conversationId}`); redirect(`/community/${conversationId}?status=notification_saved`);
}

export async function setGroupMemberRole(form: FormData) {
  const conversationId=String(form.get('conversation_id')??''), userId=String(form.get('user_id')??''), role=String(form.get('role')??'');
  if(!isCommunityUuid(conversationId)||!isCommunityUuid(userId)||!['admin','member'].includes(role)) redirect('/community');
  const {client}=await activeClient(); const { data, error }=await client.rpc('dx_set_group_member_role',{p_conversation_id:conversationId,p_user_id:userId,p_role:role});
  if (error || data !== true) redirect(`/community/${conversationId}?status=role_failed`);
  revalidatePath(`/community/${conversationId}`); redirect(`/community/${conversationId}?status=role_saved`);
}

export async function readHistory(room:string,cursor:string|null,query:string,includeCursor:boolean,viewer:string) {
  if (!isCommunityUuid(room) || (cursor!==null && !isCommunityUuid(cursor)) ||
      typeof query!=='string' || [...query].length>120 || typeof includeCursor!=='boolean' ||
      (includeCursor && (!cursor || query))) return null;
  const client=await chatClient(viewer,room);
  if(!client)return null;
  const {data,error}=await client.rpc('dx_chat_history',{
    p_room:room,p_cursor:cursor,p_query:query.trim(),p_include_cursor:includeCursor,
  });
  if(error || !Array.isArray(data)) return null;
  return historyPage(data);
}

export async function markReadThrough(room:string,message:string,viewer:string) {
  if (!isCommunityUuid(room) || !isCommunityUuid(message) || !isCommunityUuid(viewer)) return false;
  const client = await authClient(true);
  const {data:{user},error} = await client.auth.getUser();
  if (error || user?.id !== viewer || !user.email_confirmed_at) return false;
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) return false;
  const result = await client.rpc('dx_read_through',{p_room:room,p_message:message});
  return !result.error && result.data === true;
}

export async function transferGroupOwner(form:FormData) {
  const id=form.get('conversation_id');
  const successor=form.get('successor');
  if (!isCommunityUuid(id)) redirect('/community');
  if (!isCommunityUuid(successor) || form.get('confirmed')!==successor)
    redirect('/community/'+id+'?status=transfer_failed');
  const {client}=await activeClient();
  const {data,error}=await client.rpc('dx_transfer_group_owner',{p_conversation_id:id,p_successor:successor});
  revalidatePath('/community');
  revalidatePath('/community/'+id);
  redirect('/community/'+id+'?status='+(error || data!==true?'transfer_failed':'transferred'));
}
