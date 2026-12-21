import Link from 'next/link';
import './studio.css';

const sections = [
  ['members', 'Thành viên'],
  ['community', 'Báo cáo'],
  ['store', 'Cửa hàng'],
  ['content', 'Nội dung'],
  ['media', 'Thư viện ảnh'],
  ['map', 'Bản đồ & sự kiện'],
  ['games', 'Trò chơi'],
  ['notifications', 'Thông báo'],
  ['audit', 'Nhật ký'],
];

export function SubNav({ current }: { current: string }) {
  return (
    <nav className="studio-path" aria-label="Điều hướng Studio">
      <Link href="/studio">‹ Tổng quan</Link>
      <div>
        {sections.map(([key, title]) => (
          <Link
            key={key}
            prefetch={false}
            aria-current={key === current ? 'page' : undefined}
            href={key === 'content' ? '/studio?view=content' : '/studio/' + key}
          >
            {title}
          </Link>
        ))}
      </div>
    </nav>
  );
}
