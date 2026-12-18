import {authClient} from '../../lib/auth';
import {redirect} from 'next/navigation';
import {logout} from '../login/actions';
import {saveProfile} from './actions';
import ProfileMediaPicker from '../../components/profile-media-picker';
export default async function Account({searchParams}:{searchParams:Promise<{status?:string}>}){
 const client=await authClient();const {data:{user},error}=await client.auth.getUser();
 if(error||!user||!user.email_confirmed_at)redirect('/login');
 const session=await client.rpc('dx_session_active');
 if(session.error||session.data!==true) return <main><a href="/">Trang chủ</a><section className="panel auth-panel"><h1>Phiên không khả dụng</h1><p role="alert">Vui lòng đăng xuất và đăng nhập lại.</p><form action={logout}><button>Đăng xuất</button></form></section></main>;
 const [{data:profile,error:profileError},{data:ownedItems}]=await Promise.all([client.from('dx_profiles').select('display_name,quote,bio,avatar_path,cover_path,equipped_frame_product_id,equipped_theme_product_id,equipped_badge_product_id').eq('user_id',user.id).maybeSingle(),client.rpc('dx_store_my_items')]);
 const equippedBadge=(ownedItems??[]).find((item:any)=>item.product_id===profile?.equipped_badge_product_id&&item.product_type==='badge'&&item.is_equipped);
 const admin=await client.rpc('dx_is_admin');
 const avatarUrl=profile?.avatar_path?client.storage.from('dx-member-media').getPublicUrl(profile.avatar_path).data.publicUrl:null;
 const coverUrl=profile?.cover_path?client.storage.from('dx-member-media').getPublicUrl(profile.cover_path).data.publicUrl:null;
 const {status}=await searchParams;
 const messages:Record<string,string>={invalid_media:'Ảnh không thuộc tài khoản của bạn. Vui lòng chọn lại.',saved:'Đã lưu hồ sơ.',invalid:'Thông tin chưa hợp lệ.',save_failed:'Không thể lưu hồ sơ.',logout_failed:'Không thể đăng xuất.'};
 return <main><nav className="community-nav"><a href="/">Đông Xuyên • 东川</a><a href={'/members/'+user.id}>Tường nhà</a><a href="/map">Bản đồ</a><a href="/community">Cộng đồng</a><a href="/store">Cửa hàng</a><a href="/store/orders">Vật phẩm</a><a href="/notifications">Thông báo</a></nav><section className="panel auth-panel"><h1>Tài khoản của bạn</h1><p>{user.email}</p>{!admin.error&&admin.data===true&&<a href="/studio">Đông Xuyên Studio</a>}{status&&Object.hasOwn(messages,status)&&<p role="status">{messages[status]}</p>}{profileError?<p role="alert">Hồ sơ chưa khả dụng.</p>:<><form action={saveProfile} className="auth-form"><label>Tên hiển thị<input name="name" required maxLength={60} defaultValue={profile?.display_name??''}/></label><label>Quote cá nhân<textarea name="quote" maxLength={300} defaultValue={profile?.quote??''}/></label><label>Giới thiệu<textarea name="bio" maxLength={500} defaultValue={profile?.bio??''}/></label><ProfileMediaPicker initialAvatarPath={profile?.avatar_path??null} initialCoverPath={profile?.cover_path??null} initialAvatarUrl={avatarUrl} initialCoverUrl={coverUrl}/><button>Lưu hồ sơ</button></form><section aria-label="Vật phẩm hồ sơ"><h2>Huy hiệu đang dùng</h2>{equippedBadge?<p className="profile-cosmetic">✧ {equippedBadge.title}</p>:<p className="muted">Bạn chưa trang bị huy hiệu.</p>}<a href="/store/orders">Quản lý kho vật phẩm</a></section></>}<form action={logout}><button>Đăng xuất</button></form></section></main>;
}
