import Link from 'next/link';
import { requestPasswordReset } from './actions';
import { ForgotPasswordForm } from '../../components/auth-forms';

const messages: Record<string, string> = {
  sent: 'Nếu địa chỉ email có tài khoản hợp lệ, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email đó.',
  invalid: 'Vui lòng nhập địa chỉ email hợp lệ.',
  unavailable: 'Chức năng hiện chưa khả dụng. Vui lòng thử lại sau.',
};

const alertStatuses = new Set(['invalid', 'unavailable']);

export default async function ForgotPassword({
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
        <h2>Tìm lại lối về.</h2>
        <p>Khôi phục quyền truy cập tài khoản Đông Xuyên một cách an toàn.</p>
        <Link href="/">Về trang chủ</Link>
      </section>

      <section className="panel auth-panel">
        <p className="dx-kicker">ĐÔNG XUYÊN · BẢO MẬT</p>
        <h1>Khôi phục mật khẩu</h1>
        <p>
          Nhập email đã đăng ký. Vì lý do bảo mật, hệ thống không tiết lộ email có tài khoản hay
          không.
        </p>
        {hasMessage && status && (
          <p
            role={isAlert ? 'alert' : 'status'}
            className={isAlert ? 'dx-auth-alert' : 'dx-auth-status'}
          >
            {messages[status]}
          </p>
        )}
        <ForgotPasswordForm action={requestPasswordReset} />
        <p className="dx-auth-links">
          <Link href="/login">Quay lại đăng nhập</Link> · <Link href="/">Trang chủ</Link>
        </p>
      </section>
    </main>
  );
}
