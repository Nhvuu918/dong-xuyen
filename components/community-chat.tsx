'use client';
import { useReadThrough } from './use-read-through';
import ChatHistory from './chat-history';
import CommunitySync from './community-sync';
import { matchesMember, incomingSince } from '../lib/chat-sync';
import { transferGroupOwner, sendMessage, editMessage, deleteMessage, removeGroupMember, setGroupMemberRole } from '../app/community/actions';

import { useEffect, useRef, useState } from 'react';
import { papers, safePaper, paperKey, excerpt, type Paper, type ChatMessage as Message } from '../lib/chat-display';
import { claimChatDraftTabIdentity, chatDraftKey, listChatDrafts, readChatDraft, restoreChatDraft, saveChatDraft, type ChatDraftRecord, type ChatDraftTabIdentity } from '../lib/chat-drafts';

function Face({src,name}:{src?:string|null;name:string}) {
  const [failed,setFailed] = useState('');
  return src && src !== failed
    ? <img className="chat-face" alt="" src={src} onError={()=>setFailed(src)}/>
    : <span className="chat-face" aria-hidden="true">{[...name.trim()][0]?.toLocaleUpperCase('vi') || '梨'}</span>;
}

type Member = { user_id: string; display_name: string; quote: string; avatar_path: string | null; avatar_url?: string | null; role: string; last_seen_at: string | null };
export default function CommunityChat({ conversationId, currentUserId, initialMessages, members, kind }: { conversationId: string; currentUserId: string; initialMessages: Message[]; members: Member[]; kind: string }) {
  const myRole = members.find((m) => m.user_id === currentUserId)?.role ?? 'member';
  const canManage = kind === 'group' && ['owner','admin'].includes(myRole);
  const key = paperKey(currentUserId,conversationId);
  const [history,setHistory] = useState<{id:string|null;include:boolean}|null>(null);
  const [paper,setPaper] = useState<Paper>('plain');
  const [temporary,setTemporary] = useState(false);
  const [draft,setDraft] = useState('');
  const [draftScope,setDraftScope] = useState('');
  const draftScopeKey = currentUserId + ':' + conversationId;
  const draftReady = draftScope === draftScopeKey;
  const [draftKey,setDraftKey] = useState('');
  const [draftTabId,setDraftTabId] = useState('');
  const [draftStorageError,setDraftStorageError] = useState(false);
  const [recoverableDrafts,setRecoverableDrafts] = useState<ChatDraftRecord[]>([]);
  const [reply,setReply] = useState('');
  const [pendingMessageId,setPendingMessageId] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [term,setTerm]=useState('');
  const [role,setRole]=useState('');
  const visibleMembers=members.filter(m=>matchesMember(m,term,role));
  const [anchor,setAnchor]=useState('');
  const incoming=anchor ? incomingSince(initialMessages,anchor,currentUserId) : 0;
  const previousTail=useRef(initialMessages.at(-1)?.id);
  const list = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const last = initialMessages.at(-1);
  const end = useReadThrough(currentUserId,conversationId,last?.id,Boolean(history));
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    const update=()=>setOffline(!navigator.onLine);
    update();
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{
      window.removeEventListener('online',update);
      window.removeEventListener('offline',update);
    };
  },[]);
  const index = new Map(initialMessages.map(m=>[m.id,m]));
  const faces = new Map(members.map(m=>[m.user_id,m.avatar_url]));
  const target = index.get(reply);
  const replying = target && !target.deleted_at ? target : null;

  useEffect(()=>{
    const restore = () => {
      try { setPaper(safePaper(localStorage.getItem(key))); }
      catch { setTemporary(true); }
    };
    restore();
    const changed = (event:StorageEvent) => { if (event.key===key || event.key===null) restore(); };
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[key]);
  useEffect(()=>{
    let active = true;
    let tabIdentity: ChatDraftTabIdentity | null = null;
    setDraftScope('');
    setDraft('');
    setDraftStorageError(false);
    setDraftKey('');
    setDraftTabId('');
    setRecoverableDrafts([]);
    void claimChatDraftTabIdentity(
      sessionStorage,
      (name) => new BroadcastChannel(name),
      () => crypto.randomUUID(),
    ).then((identity)=>{
      if (!active) { identity.close(); return; }
      tabIdentity = identity;
      const storageKey = chatDraftKey(currentUserId,conversationId,identity.tabId);
      if (!storageKey) throw new Error('Invalid draft scope');
      setDraftTabId(identity.tabId);
      setDraftKey(storageKey);
      const own = readChatDraft(localStorage,storageKey,currentUserId,conversationId);
      const restoredReply = own?.replyTo ?? '';
      setDraft(own?.body ?? '');
      setReply(restoredReply);
      setPendingMessageId(
        own?.clientMessageId && (own.replyTo ?? null)===(restoredReply || null)
          ? own.clientMessageId
          : (own?.body ? crypto.randomUUID() : '')
      );
      setRecoverableDrafts(listChatDrafts(localStorage,currentUserId,conversationId,identity.tabId));
      setDraftStorageError(false);
      setDraftScope(draftScopeKey);
    }).catch(()=>{
      if (!active) return;
      setDraftStorageError(true);
      setDraftScope(draftScopeKey);
    });
    return ()=>{
      active = false;
      tabIdentity?.close();
    };
  },[currentUserId,conversationId]);

  useEffect(()=>{
    if (!draftReady || !draftKey || !draftTabId || draftStorageError) return;
    try {
      const saved = saveChatDraft(localStorage,draftKey,{
        version:1,userId:currentUserId,conversationId,tabId:draftTabId,body:draft,updatedAt:Date.now(),
        ...(pendingMessageId ? {clientMessageId:pendingMessageId} : {}),
        replyTo:reply || null,
      });
      if (!saved) setDraftStorageError(true);
      setRecoverableDrafts(listChatDrafts(localStorage,currentUserId,conversationId,draftTabId));
    } catch { setDraftStorageError(true); }
  },[draft,draftReady,draftKey,draftTabId,draftStorageError,currentUserId,conversationId,pendingMessageId,reply]);

  useEffect(()=>{
    if (!draftReady || !draftTabId) return;
    const changed = (event:StorageEvent) => {
      const prefix = `dx.chat.draft.v1.${currentUserId}.${conversationId}.`;
      if (event.key === null || event.key.startsWith(prefix)) {
        try { setRecoverableDrafts(listChatDrafts(localStorage,currentUserId,conversationId,draftTabId)); }
        catch { setDraftStorageError(true); }
      }
    };
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[draftReady,draftTabId,currentUserId,conversationId]);

  function choose(value:string) {
    const next = safePaper(value);
    setPaper(next);
    try {
      if (next==='plain') localStorage.removeItem(key);
      else localStorage.setItem(key,next);
      setTemporary(false);
    } catch { setTemporary(true); }
  }
  function bottom() {
    if (list.current) list.current.scrollTop=list.current.scrollHeight;
    follow.current=true;
    setAnchor('');
  }
  useEffect(()=>{
    const previous=previousTail.current;
    previousTail.current=last?.id;
    if (follow.current) bottom();
    else if (previous && last && previous!==last.id) setAnchor(old=>old || previous);
  },[last?.id,last?.sender_id,currentUserId]);

  function recoverDraft(record:ChatDraftRecord) {
    if (!draftKey || !draftTabId || draft.trim()) return;
    try {
      if (restoreChatDraft(localStorage,record,draftKey,draftTabId)) {
        const restoredReply = record.replyTo ?? '';
        setDraft(record.body);
        setReply(restoredReply);
        setPendingMessageId(
          record.clientMessageId && (record.replyTo ?? null)===(restoredReply || null)
            ? record.clientMessageId
            : crypto.randomUUID()
        );
        setRecoverableDrafts(listChatDrafts(localStorage,currentUserId,conversationId,draftTabId));
      }
    } catch { setDraftStorageError(true); }
  }

  async function submit(form:FormData) {
    if (busy || !navigator.onLine || !draft.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await sendMessage(form);
      if (!result.ok) { setError(result.message); return; }
      setDraft('');
      if (draftKey) { try { localStorage.removeItem(draftKey); } catch { setDraftStorageError(true); } }
      setReply('');
      bottom();
    } catch {
      setError('Chưa xác nhận được kết quả gửi. Hãy kiểm tra tin mới nhất trước khi gửi lại.');
    } finally { setBusy(false); }
  }

  return <div className="chat-shell">
    <section className="chat-main" aria-label="Tin nhắn">
      <div className="chat-bar">
        <CommunitySync userId={currentUserId} conversationId={conversationId}/>
        <button className="open-history" type="button" onClick={()=>setHistory({id:null,include:false})}>Tìm tin nhắn</button>
        <label>Nền <select aria-label="Nền cuộc trò chuyện" value={paper} onChange={e=>choose(e.target.value)}>
          {Object.entries(papers).map(([code,label])=><option key={code} value={code}>{label}</option>)}
        </select></label>
      </div>
      {history && <ChatHistory room={conversationId} anchor={history} live={initialMessages} close={()=>setHistory(null)}/>}
      {temporary && <small role="status">Trình duyệt không cho lưu nền. Lựa chọn chỉ áp dụng trên trang này.</small>}
      <div className="message-list" data-paper={paper} role="log" tabIndex={0} aria-label="Lịch sử tin nhắn" ref={list}
        onScroll={e=>{
          const el=e.currentTarget;
          follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<48;
          if (follow.current) setAnchor('');
        }}>
        {initialMessages.length>=80 && <button className="older-link" onClick={()=>setHistory({id:initialMessages[0].id,include:false})}>Xem tin cũ hơn ↑</button>}
        {initialMessages.map(m=>{
          const mine=m.sender_id===currentUserId;
          const quoted=m.reply_to ? index.get(m.reply_to) : undefined;
          return <div className={'chat-row'+(mine?' own':'')} key={m.id}>
            <a className="face-link" aria-label={'Hồ sơ '+m.sender_name} href={'/members/'+m.sender_id}>
              <Face src={faces.get(m.sender_id)} name={m.sender_name}/>
            </a>
            <article className={'chat-message'+(mine?' mine':'')} tabIndex={-1} id={'msg-'+m.id}>
              <div className="bubble-head"><strong>{mine?'Bạn':m.sender_name}</strong>
                <time dateTime={m.created_at} suppressHydrationWarning>{new Date(m.created_at).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'})}</time>
              </div>
              {m.deleted_at ? <p className="muted"><i>Tin nhắn đã được thu hồi</i></p> : <>
                {m.reply_to && <button className="chat-quote" type="button" onClick={()=>quoted ? document.getElementById('msg-'+m.reply_to)?.focus() : setHistory({id:m.reply_to,include:true})}>
                  {quoted && !quoted.deleted_at && <b>{quoted.sender_name} · </b>}{quoted ? excerpt(quoted) : 'Mở tin nhắn gốc ↗'}
                </button>}
                <p>{m.body}</p>
                {m.edited_at && <small>Đã chỉnh sửa</small>}
                <div className="message-tools">
                  <button type="button" disabled={busy} onClick={()=>{setReply(m.id);setPendingMessageId(crypto.randomUUID());editor.current?.focus();}}>Trả lời</button>
                  {mine && <>
                    <details><summary>Sửa</summary><form action={editMessage}>
                      <input type="hidden" name="conversation_id" value={conversationId}/>
                      <input type="hidden" name="message_id" value={m.id}/>
                      <textarea key={m.edited_at} name="body" aria-label="Sửa tin nhắn" defaultValue={m.body} maxLength={4000} required/>
                      <button>Lưu</button>
                    </form></details>
                    <form action={deleteMessage}>
                      <input type="hidden" name="conversation_id" value={conversationId}/>
                      <input type="hidden" name="message_id" value={m.id}/>
                      <button type="submit">Thu hồi</button>
                    </form>
                  </>}
                </div>
              </>}
            </article>
          </div>;
        })}
        {!initialMessages.length && <div className="empty-chat"><span>梨</span><p>Cuộc trò chuyện bắt đầu từ đây.</p></div>}
        <div ref={end} className="read-marker" aria-hidden="true"/>
      </div>
      {incoming!==0 && <button className="chat-jump" onClick={bottom} aria-live="polite">
        {incoming===null?'Về tin mới nhất':incoming+' tin nhắn mới'} ↓
      </button>}
      {reply && <div className="reply-preview">
        <span>{replying ? <><b>Trả lời {replying.sender_name}</b> · {excerpt(replying)}</> : 'Tin nhắn gốc nằm ngoài phần đang xem. Vẫn có thể gửi hoặc bỏ trích dẫn.'}</span>
        <button type="button" disabled={busy} aria-label="Bỏ trích dẫn" onClick={()=>{setReply('');setPendingMessageId(crypto.randomUUID());}}>×</button>
      </div>}
      {offline && <p className="offline-draft" role="status">Mất kết nối. Bạn vẫn có thể soạn tin. Khi có mạng, hãy nhấn Gửi.</p>}
      {draftStorageError && <p className="draft-storage-warning" role="status">Không thể lưu bản nháp trên thiết bị này. Hãy giữ trang mở để tránh mất nội dung.</p>}
      {!draftStorageError && recoverableDrafts.length>0 && <div className="draft-recovery" role="status"><span>{draft.trim() ? 'Hãy gửi hoặc xóa bản nháp hiện tại trước khi khôi phục.' : `Có ${recoverableDrafts.length} bản nháp từ phiên trò chuyện khác.`}</span><button type="button" disabled={Boolean(draft.trim())} onClick={()=>recoverDraft(recoverableDrafts[0])}>Khôi phục bản nháp mới nhất</button></div>}
      {error && <p role="alert">{error}</p>}
      <form action={submit} className="chat-composer">
        <input type="hidden" name="conversation_id" value={conversationId}/>
        <input type="hidden" name="reply_to" value={reply || ''}/>
        <input type="hidden" name="client_message_id" value={pendingMessageId}/>
        <textarea name="body" ref={editor} value={draftReady ? draft : ''} readOnly={busy || !draftReady} onChange={e=>{setDraft(e.target.value);setPendingMessageId(crypto.randomUUID());}}
          required maxLength={4000} rows={2} placeholder={draftReady ? 'Viết tin nhắn…' : 'Đang khôi phục bản nháp…'} aria-label="Nội dung tin nhắn"/>
        <button type="submit" disabled={busy || !draftReady || offline || !draft.trim()}>{busy?'Đang gửi…':'Gửi'}</button>
      </form>
    </section>
    <aside className="chat-members"><details className="dx-member-drawer" open><summary>{kind === 'direct' ? 'Thành viên' : `Thành viên (${members.length})`}</summary>
      {kind!=='direct' && <div className="member-filter">
        <input type="search" aria-label="Tìm thành viên trong nhóm" placeholder="Tìm theo tên…" value={term} onChange={e=>setTerm(e.target.value)}/>
        {kind==='group' && <select aria-label="Lọc vai trò" value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">Mọi vai trò</option><option value="owner">Chủ nhóm</option>
          <option value="admin">Quản trị viên</option><option value="member">Thành viên</option>
        </select>}
        {(term || role) && <button type="button" className="button-subtle" onClick={()=>{setTerm('');setRole('');}}>Xóa lọc · {visibleMembers.length} kết quả</button>}
      </div>}
      {visibleMembers.map((m) => <div className="chat-member" key={m.user_id}>{m.avatar_url ? <img className="member-avatar-image" src={m.avatar_url} alt=""/> : <span className="member-avatar">{m.display_name.slice(0,1).toUpperCase()}</span>}<span><strong><a href={`/members/${m.user_id}`}>{m.display_name}</a></strong><small>{m.role === 'owner' ? 'Chủ nhóm' : m.role === 'admin' ? 'Quản trị viên' : 'Thành viên'} · {m.last_seen_at && Date.now() - new Date(m.last_seen_at).getTime() < 120000 ? 'Đang hoạt động' : 'Ngoại tuyến'}</small></span>{canManage&&myRole==='owner'&&m.user_id!==currentUserId&&m.role!=='owner'&&<form key={m.role} action={setGroupMemberRole} className="member-role-form"><input type="hidden" name="conversation_id" value={conversationId}/><input type="hidden" name="user_id" value={m.user_id}/><select name="role" defaultValue={m.role} aria-label={`Vai trò của ${m.display_name}`}><option value="member">Thành viên</option><option value="admin">Quản trị nhóm</option></select><button className="button-subtle member-remove" type="submit">Lưu</button></form>}{canManage&&m.user_id!==currentUserId&&m.role!=='owner'&&<form action={removeGroupMember}><input type="hidden" name="conversation_id" value={conversationId}/><input type="hidden" name="user_id" value={m.user_id}/><button className="button-subtle member-remove" type="submit">Gỡ</button></form>}
        {kind==='group' && myRole==='owner' && m.user_id!==currentUserId && <details className="owner-transfer">
          <summary>Bàn giao quyền chủ nhóm</summary>
          <form action={transferGroupOwner}>
            <input type="hidden" name="conversation_id" value={conversationId}/>
            <input type="hidden" name="successor" value={m.user_id}/>
            <label><input type="checkbox" required name="confirmed" value={m.user_id}/> Trao quyền cho {m.display_name}. Tôi sẽ trở thành quản trị viên và cần chủ mới bàn giao lại nếu muốn lấy lại quyền.</label>
            <button type="submit">Xác nhận bàn giao</button>
          </form>
        </details>}
      </div>)}
    </details></aside>
  </div>;
}
