'use client';
import NavIcon from './frontend-icons';
import AppearancePanel from './appearance-panel';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Content } from '../lib/content-schema';
const destinations = [ ['/', 'home', 'Trang chủ'], ['/community','community','Cộng đồng'], ['/games','games','Trò chơi'], ['/map','map','Bản đồ'], ['/store','store','Cửa hàng'], ['/notifications','notifications','Thông báo'], ['/account','account','Tài khoản'] ] as const;
export default function FrontendShell({children, content}:{children:ReactNode;content:Content}) {
 const path=usePathname();
 if(path==='/') return <>{children}</>;
 const active=(href:string)=>href==='/'?path==='/':path===href||path.startsWith(href+'/')||(href==='/community'&&path.startsWith('/members/'));
 return <div className="dx-app-shell"><a className="dx-skip" href="#dx-workspace">Chuyển đến nội dung</a><aside className="dx-rail"><a className="dx-rail-brand" href="/"><img src={content.brandAvatar||content.logo} alt=""/><span>{content.name}<small>{content.han}</small></span></a><nav aria-label="Điều hướng hệ thống">{destinations.map(([href,icon,label])=><a key={href} href={href} aria-current={active(href)?'page':undefined}><span aria-hidden="true"><NavIcon name={icon}/></span><span>{label}</span></a>)}</nav><AppearancePanel defaults={content.appearance}/></aside><div className="dx-workspace" id="dx-workspace" tabIndex={-1}>{children}</div></div>;
}
