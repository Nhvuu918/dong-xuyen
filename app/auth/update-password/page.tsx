import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authClient } from '../../../lib/auth';
import { updatePassword } from './actions';
import { UpdatePasswordForm } from '../../../components/auth-forms';

const messages: Record<string, string> = {
  invalid: 'Mật khẩu phải có ít nhất 12 ký tự, tối đa 128 ký tự và hai ô phải trùng nhau.',
  failed: 'Không thể cập nhật mật khẩu. Vui lòng thử lại.',
};

export default async function UpdatePassword({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login?status=callback');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');

  const { status } = await searchParams;
  const hasMessage = Boolean(status && Object.hasOwn(messages, status));

  return (
    <main className="dx-login">
      <section className="dx-login-art">
        <img src="/pear-blossom.svg" alt="" width={230} height={230} decoding="async" />
        <p lang="zh-Hans">东川 · 梨花</p>
        <h2>Đặt lại mật khẩu mới.</h2>
        <p>Chọn mật khẩu mạnh từ 12 đến 128 ký tự để bảo vệ tài khoản của bạn.</p>
        <Link href="/">Về trang chủ</Link>
      </section>

      <section className="panel auth-panel">
        <p className="dx-kicker">ĐÔNG XUYÊN · BẢO MẬT</p>
        <h1>Đặt mật khẩu mới</h1>
        <p>Mật khẩu mới cần có ít nhất 12 ký tự, tối đa 128 ký tự và trùng khớp ở cả hai ô.</p>
        {hasMessage && status && (
          <p role="alert" className="dx-auth-alert">
            {messages[status]}
          </p>
        )}
        <UpdatePasswordForm action={updatePassword} />
        <p className="dx-auth-links">
          <Link href="/login">Quay lại đăng nhập</Link> · <Link href="/">Trang chủ</Link>
        </p>
      </section>
    </main>
  );
}
