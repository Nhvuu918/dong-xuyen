'use client';
import Link from 'next/link';
import NavIcon, { type NavIconName } from './frontend-icons';
import AppearancePanel from './appearance-panel';
import { usePathname } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import Loading from './loading';
import type { Content } from '../lib/content-schema';

const baseDestinations: ReadonlyArray<readonly [string, NavIconName, string]> = [
  ['/', 'home', 'Trang chủ'],
  ['/community', 'community', 'Cộng đồng'],
  ['/games', 'games', 'Trò chơi'],
  ['/map', 'map', 'Sơn Hà Đồ'],
  ['/store', 'store', 'Cửa hàng'],
  ['/notifications', 'notifications', 'Thông báo'],
  ['/account', 'account', 'Tài khoản'],
];

const shellHiddenRoutes = new Set(['/', '/login', '/forgot-password', '/auth/update-password']);

export default function FrontendShell({
  children,
  content,
  isAdmin = false,
}: {
  children: ReactNode;
  content: Content;
  isAdmin?: boolean;
}) {
  const path = usePathname();
  if (shellHiddenRoutes.has(path)) return <>{children}</>;

  const destinations = isAdmin
    ? [...baseDestinations, ['/studio', 'studio', 'Studio'] as const]
    : baseDestinations;

  const active = (href: string) =>
    href === '/'
      ? path === '/'
      : path === href ||
        path.startsWith(href + '/') ||
        (href === '/community' && path.startsWith('/members/'));

  return (
    <div className="dx-app-shell">
      <a className="dx-skip" href="#dx-workspace">
        Chuyển đến nội dung
      </a>
      <aside className="dx-rail">
        <Link className="dx-rail-brand" href="/" title={`${content.name} • ${content.han}`}>
          <img src={content.brandAvatar || content.logo} alt="" width={38} height={38} decoding="async" />
          <span>
            {content.name}
            <small lang="zh-Hans">{content.han}</small>
          </span>
        </Link>
        <nav aria-label="Điều hướng hệ thống">
          {destinations.map(([href, icon, label]) => (
            <Link
              key={href}
              href={href}
              prefetch={href === '/map' ? false : undefined}
              title={label}
              aria-current={active(href) ? 'page' : undefined}
            >
              <span aria-hidden="true">
                <NavIcon name={icon} />
              </span>
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <AppearancePanel defaults={content.appearance} />
      </aside>
      <div className="dx-workspace" id="dx-workspace" tabIndex={-1}>
        {/* The streamed map segment can still be pending when the shell hydrates.
            Keep the boundary in the client shell so React can claim the workspace once. */}
        {path === '/map' ? <Suspense fallback={<Loading />}>{children}</Suspense> : children}
      </div>
    </div>
  );
}
