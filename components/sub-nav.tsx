import Link from 'next/link';

export type SubNavItem = {
 href: string;
 label: string;
 active?: boolean;
};

export type BreadcrumbItem = {
 href?: string;
 label: string;
};

/**
 * Contextual sub-navigation bar and optional breadcrumb trail for workspace routes.
 */
export function SubNav({
 items,
 breadcrumbs,
 label = 'Điều hướng mục',
}: {
 items: SubNavItem[];
 breadcrumbs?: BreadcrumbItem[];
 label?: string;
}) {
 return (
  <div className="dx-subnav-wrap">
   {breadcrumbs && breadcrumbs.length > 0 ? (
    <nav className="dx-breadcrumbs" aria-label="Đường dẫn">
     {breadcrumbs.map((crumb, index) => (
      <span key={`${crumb.label}-${index}`} className="dx-breadcrumb-item">
       {index > 0 ? <span className="dx-breadcrumb-sep" aria-hidden="true">/</span> : null}
       {crumb.href ? (
        <Link href={crumb.href}>{crumb.label}</Link>
       ) : (
        <span aria-current="page">{crumb.label}</span>
       )}
      </span>
     ))}
    </nav>
   ) : null}
   {items.length > 0 ? (
    <nav className="dx-subnav" aria-label={label}>
     {items.map((item) => (
      <Link
       key={item.href}
       href={item.href}
       aria-current={item.active ? 'page' : undefined}
       className={item.active ? 'is-active' : undefined}
      >
       {item.label}
      </Link>
     ))}
    </nav>
   ) : null}
  </div>
 );
}
