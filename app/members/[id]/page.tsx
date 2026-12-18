import ProfileWall, {type WallQuery} from '../../../components/profile-wall';
import { authClient } from '../../../lib/auth';
import { redirect, notFound } from 'next/navigation';
import { startDirect, sendFriendRequest, respondFriendRequest, removeFriend, blockMember, reportCommunityItem } from '../../community/actions';
import PresenceHeartbeat from '../../../components/presence-heartbeat';
import { isCommunityUuid } from '../../../lib/community-security';
type Params=Promise<{id:string}>;
type OwnedItem={product_id:string;product_type:string;title:string;is_equipped:boolean};
const profileNotices:Record<string,string>={
  friend_sent:'Đã gửi lời mời kết bạn.',
  friend_accepted:'Hai bạn đã trở thành bạn bè.',
  friend_rejected:'Đã từ chối lời mời kết bạn.',
  friend_failed:'Không thể cập nhật trạng thái kết bạn.',
  unfriended:'Đã cập nhật kết nối bạn bè.',
  unfriend_failed:'Không thể hủy kết nối bạn bè.',
  reported:'Đã gửi báo cáo tới quản trị viên.',
  report_failed:'Không thể gửi báo cáo.',
};
export default async function MemberProfile({params,searchParams}:{params:Params;searchParams:Promise<WallQuery>}) {
  const {id}=await params; if(!isCommunityUuid(id)) notFound();
  const client=await authClient(); const {data:{user},error}=await client.auth.getUser();
  if(error||!user?.email_confirmed_at) redirect('/login');
  const session=await client.rpc('dx_session_active'); if(session.error||session.data!==true) redirect('/login?status=session');
  const own=user.id===id;
  let profile:any=null;
  let profileError:any=null;
  let friendState='none';
  if(own) {
    const [{data,error:ownErr},{data:items}]=await Promise.all([
      client.from('dx_profiles').select('user_id,display_name,quote,bio,avatar_path,cover_path,equipped_frame_product_id,equipped_theme_product_id,equipped_badge_product_id').eq('user_id',id).maybeSingle(),
      client.rpc('dx_store_my_items')
    ]);
    profileError=ownErr;
    if(data) {
      const owned=(Array.isArray(items)?items:[]) as OwnedItem[];
      const equippedTitle=(productId:string|null,type:string)=>owned.find(i=>i.product_id===productId&&i.product_type===type&&i.is_equipped)?.title??null;
      profile={
        ...data,
        equipped_frame_title:equippedTitle(data.equipped_frame_product_id,'profile_frame'),
        equipped_theme_title:equippedTitle(data.equipped_theme_product_id,'profile_theme'),
        equipped_badge_title:equippedTitle(data.equipped_badge_product_id,'badge'),
      };
    }
  } else {
    const [res,stateRes]=await Promise.all([
      client.rpc('dx_get_member_profile',{p_user_id:id}),
      client.rpc('dx_get_friendship_state',{p_other_user:id})
    ]);
    profileError=res.error;
    profile=Array.isArray(res.data)?res.data[0]:null;
    friendState=typeof stateRes.data==='string'?stateRes.data:(profile?.friend_status??'none');
  }
  if(profileError||!profile) notFound();
  const query=await searchParams;
  const avatar=profile.avatar_path?client.storage.from('dx-member-media').getPublicUrl(profile.avatar_path).data.publicUrl:null;
  const cover=profile.cover_path?client.storage.from('dx-member-media').getPublicUrl(profile.cover_path).data.publicUrl:null;
  const online=own || (profile.last_seen_at && Date.now()-new Date(profile.last_seen_at).getTime()<120000);
  const returnTo='/members/'+id;
  return <main><PresenceHeartbeat/><nav className="community-nav"><a href="/community">← Cộng đồng</a><a href="/notifications">Thông báo</a><a href="/account">Tài khoản</a></nav>
    {query.status && Object.hasOwn(profileNotices,query.status) && <p role="status" className="community-status">{profileNotices[query.status]}</p>}
    <section className="member-profile panel dx-profile-editorial">
      <div className="member-cover" style={cover?{backgroundImage:`url("${cover}")`}:undefined}><span>梨花 · 东川</span></div>
      <div className="member-profile-head">{avatar?<img className="member-profile-avatar" src={avatar} alt=""/>:<span className="member-profile-avatar fallback-avatar">{profile.display_name.slice(0,1)}</span>}<div><h1>{profile.display_name}</h1><p>{online?'Đang hoạt động':'Thành viên Đông Xuyên'}</p></div></div>
      {profile.equipped_frame_title&&<p className="profile-cosmetic">✿ {profile.equipped_frame_title}</p>}{profile.equipped_theme_title&&<p className="profile-cosmetic">主题 · {profile.equipped_theme_title}</p>}{profile.equipped_badge_title&&<p className="profile-cosmetic" aria-label="Huy hiệu đang trang bị">✧ {profile.equipped_badge_title}</p>}
      <div className="dx-profile-story">{profile.quote&&<blockquote>{profile.quote}</blockquote>}{profile.bio&&<p className="member-bio">{profile.bio}</p>}</div>
      {own?<a className="dx-profile-edit" href="/account">Chỉnh sửa hồ sơ →</a>:<>
      <div className="member-profile-actions"><form action={startDirect}><input type="hidden" name="user_id" value={profile.user_id}/><button type="submit">Nhắn tin</button></form>
        {(friendState==='none'||friendState==='rejected')&&<form action={sendFriendRequest}><input type="hidden" name="user_id" value={profile.user_id}/><input type="hidden" name="return_to" value={returnTo}/><button className="button-subtle">Kết bạn</button></form>}
        {friendState==='outgoing'&&<><span className="revision-tag">Đã gửi lời mời</span><form action={removeFriend}><input type="hidden" name="user_id" value={profile.user_id}/><input type="hidden" name="return_to" value={returnTo}/><button className="button-subtle">Hủy lời mời</button></form></>}
        {friendState==='incoming'&&<><form action={respondFriendRequest}><input type="hidden" name="user_id" value={profile.user_id}/><input type="hidden" name="accept" value="true"/><input type="hidden" name="return_to" value={returnTo}/><button>Chấp nhận</button></form><form action={respondFriendRequest}><input type="hidden" name="user_id" value={profile.user_id}/><input type="hidden" name="accept" value="false"/><input type="hidden" name="return_to" value={returnTo}/><button className="button-subtle">Từ chối</button></form></>}
        {friendState==='accepted'&&<><span className="revision-tag">Đã là bạn bè</span><a className="button-subtle" href={'/store/wallet?to='+profile.user_id}>Tặng Coin</a><form action={removeFriend}><input type="hidden" name="user_id" value={profile.user_id}/><input type="hidden" name="return_to" value={returnTo}/><button className="button-subtle">Hủy kết bạn</button></form></>}
        <form action={blockMember}><input type="hidden" name="user_id" value={profile.user_id}/><button className="button-subtle">Chặn</button></form>
      </div>
      <details className="profile-report"><summary>Báo cáo thành viên</summary><form action={reportCommunityItem} className="community-form"><input type="hidden" name="target_type" value="user"/><input type="hidden" name="target_id" value={profile.user_id}/><input type="hidden" name="return_to" value={returnTo}/><label>Lý do<select name="reason"><option>Spam</option><option>Quấy rối</option><option>Giả mạo</option><option>Nội dung không phù hợp</option><option>Khác</option></select></label><label>Chi tiết<textarea name="details" maxLength={1000}/></label><button>Gửi báo cáo</button></form></details>
      </>}
    </section>
    <ProfileWall owner={id} viewer={user.id} name={profile.display_name} query={query}/>
  </main>;
}
