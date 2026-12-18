import {requestPasswordReset} from './actions';
export default async function ForgotPassword({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {status}=await searchParams;
 const messages:Record<string,string>={sent:'Nếu địa chỉ email có tài khoản hợp lệ, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email đó.',invalid:'Vui lòng nhập địa chỉ email hợp lệ.',unavailable:'Chức năng hiện chưa khả dụng. Vui lòng thử lại sau.'};
 return <main><a href="/">Đông Xuyên • 东川</a><section className="panel auth-panel"><h1>Khôi phục mật khẩu</h1><p>Nhập email đã đăng ký. Vì lý do bảo mật, hệ thống không tiết lộ email có tài khoản hay không.</p>{status&&messages[status]&&<p role="status">{messages[status]}</p>}<form action={requestPasswordReset} className="auth-form"><label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label><button type="submit">Gửi hướng dẫn đặt lại mật khẩu</button></form><p><a href="/login">Quay lại đăng nhập</a></p></section></main>;
}
