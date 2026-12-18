'use client';

import Link from 'next/link';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="dx-state" role="alert">
      <img src="/pear-blossom.svg" alt="" width={90} height={90} decoding="async" />
      <p className="dx-kicker">ĐÔNG XUYÊN • 东川</p>
      <h1>Chưa thể tải nội dung</h1>
      <p>Vui lòng thử lại hoặc trở về trang chủ.</p>
      <div className="dx-hero-actions">
        <button type="button" className="dx-primary-cta" onClick={reset}>
          Thử lại
        </button>
        <Link className="dx-secondary-cta" href="/">
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}
