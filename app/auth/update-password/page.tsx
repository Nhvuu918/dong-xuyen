import {authClient} from '../../../lib/auth';
import {redirect} from 'next/navigation';
import {updatePassword} from './actions';
export default async function UpdatePassword({searchParams}:{searchParams:Promise<{status?:string}>}){
 const client=await authClient();
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user?.email_confirmed_at) redirect('/login?status=callback');
 const session=await client.rpc('dx_session_active');
 if(session.error||session.data!==true) redirect('/login?status=session');
 const {status}=await searchParams;
 const messages:Record<string,string>={invalid:'Mật khẩu phải có ít nhất 12 ký tự, tối đa 128 ký tự và hai ô phải trùng nhau.',failed:'Không thể cập nhật mật khẩu. Vui lòng thử lại.'};
 return <main><a href="/">Đông Xuyên • 东川</a><section className="panel auth-panel"><h1>Đặt mật khẩu mới</h1>{status&&messages[status]&&<p role="alert">{messages[status]}</p>}<form action={updatePassword} className="auth-form"><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label><label>Nhập lại mật khẩu<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label><button type="submit">Cập nhật mật khẩu</button></form></section></main>;
}
