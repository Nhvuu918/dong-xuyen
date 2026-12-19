import Link from 'next/link';
import { authenticate } from './actions';
import { LoginForm } from '../../components/auth-forms';

const messages: Record<string, string> = {
  gmail: 'Vui lòng dùng địa chỉ @gmail.com để đăng ký.',
  unavailable: 'Dịch vụ tài khoản chưa sẵn sàng. Vui lòng thử lại sau.',
  session: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  invalid: 'Thông tin chưa hợp lệ.',
  failed: 'Không thể đăng nhập. Kiểm tra thông tin và xác thực email.',
  check: 'Nếu yêu cầu hợp lệ, hãy kiểm tra email xác thực.',
  callback: 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.',
  password_updated: 'Mật khẩu đã được đổi. Vui lòng đăng nhập lại.',
  password_updated_warning:
    'Mật khẩu đã đổi nhưng chưa thể thu hồi toàn bộ phiên. Hãy kiểm tra các thiết bị đang đăng nhập.',
};

const alertStatuses = new Set([
  'gmail',
  'unavailable',
  'session',
  'invalid',
  'failed',
  'callback',
  'password_updated_warning',
]);

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const hasMessage = Boolean(status && Object.hasOwn(messages, status));
  const isAlert = Boolean(status && alertStatuses.has(status));

  return (
    <main className="dx-login">
      <section className="dx-login-art">
        <img src="/pear-blossom.svg" alt="" width={230} height={230} decoding="async" />
        <p lang="zh-Hans">东川 · 梨花</p>
        <h2>Chào mừng trở về.</h2>
        <p>Một không gian, nhiều câu chuyện.</p>
        <Link href="/">Về trang chủ</Link>
      </section>

      <section className="panel auth-panel">
        <p className="dx-kicker">ĐÔNG XUYÊN · THÀNH VIÊN</p>
        <h1>Tài khoản</h1>
        {hasMessage && status && (
          <p
            role={isAlert ? 'alert' : 'status'}
            className={isAlert ? 'dx-auth-alert' : 'dx-auth-status'}
          >
            {messages[status]}
          </p>
        )}
        <LoginForm
          action={authenticate}
          initialMode={status === 'gmail' ? 'signup' : 'login'}
        />
        <p className="dx-auth-links">
          <Link href="/forgot-password">Quên mật khẩu?</Link> ·{' '}
          <Link href="/">Trang chủ</Link>
        </p>
      </section>
    </main>
  );
}
