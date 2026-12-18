'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body>
        <main className="dx-state" role="alert">
          <img src="/pear-blossom.svg" alt="" />
          <p className="dx-kicker">ĐÔNG XUYÊN • 东川</p>
          <h1>Không gian tạm gián đoạn</h1>
          <p>Đã có sự cố ngoài dự kiến khi tải trang. Vui lòng thử lại.</p>
          {error.digest && <small>Mã đối chiếu: {error.digest}</small>}
          <div className="dx-hero-actions">
            <button type="button" className="dx-primary-cta" onClick={reset}>
              Thử lại
            </button>
            <a className="dx-secondary-cta" href="/">
              Về trang chủ
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
