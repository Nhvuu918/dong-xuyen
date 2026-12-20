import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="dx-state">
      <img src="/pear-blossom.svg" alt="" width={90} height={90} decoding="async" />
      <p className="dx-kicker">404 · 东川</p>
      <h1>Không tìm thấy trang</h1>
      <p>Đường dẫn có thể đã thay đổi hoặc không còn tồn tại.</p>
      <div className="dx-hero-actions">
        <Link className="dx-primary-cta" href="/">
          Về trang chủ
        </Link>
        <Link className="dx-secondary-cta" href="/community">
          Cộng đồng
        </Link>
        <Link className="dx-secondary-cta" href="/games">
          Trò chơi
        </Link>
        <Link className="dx-secondary-cta" href="/map">
          Bản đồ
        </Link>
        <Link className="dx-secondary-cta" href="/store">
          Cửa hàng
        </Link>
      </div>
    </main>
  );
}
