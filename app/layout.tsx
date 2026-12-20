export const dynamic = 'force-dynamic';
export const metadata = { title: 'Đông Xuyên • 东川' };
import type { ReactNode } from 'react';
import './fonts.css';
import './tokens.css';
import './globals.css';
import './frontend-foundation.css';
import './chat.css';
import './wall.css';
import './frontend-workspace.css';
import './frontend-detail.css';
import './frontend-polish.css';
import './frontend-brand.css';
import './typography.css';
import FrontendShell from './frontend-shell';
import AppearanceSync from './appearance-sync';
import appearanceConfig from '../lib/appearance.json';
import { readPublishedContent } from '../lib/content';
import { authClient } from '../lib/auth';

export default async function Layout({ children }: { children: ReactNode }) {
  const content = await readPublishedContent();
  let isAdmin = false;
  try {
    const client = await authClient();
    const { data: { user } } = await client.auth.getUser();
    if (user?.email_confirmed_at) {
      const [session, admin] = await Promise.all([
        client.rpc('dx_session_active'),
        client.rpc('dx_is_admin'),
      ]);
      isAdmin = !session.error && session.data === true && !admin.error && admin.data === true;
    }
  } catch {
    // Public and unconfigured environments never expose admin navigation.
  }

  const initialTheme = content.appearance.defaultMode === 'dark' ? 'dark' : 'light';
  const bootstrapScript = `(()=>{try{var k='dong-xuyen.appearance.v1';var P=${JSON.stringify(appearanceConfig.palettes)};var M=${JSON.stringify(appearanceConfig.modes)};var F=${JSON.stringify(Object.keys(appearanceConfig.fonts))};var d=${JSON.stringify(content.appearance)};var s=JSON.parse(localStorage.getItem(k)||'null');var p=(s&&typeof s==='object'&&P.indexOf(s.palette)>-1&&M.indexOf(s.mode)>-1&&F.indexOf(s.font)>-1)?s:{palette:d.defaultPalette,mode:d.defaultMode,font:d.defaultFont};var r=document.documentElement;r.dataset.palette=p.palette;r.dataset.font=p.font;r.dataset.theme=p.mode==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p.mode;}catch(e){}})();`;

  return (
    <html
      lang="vi"
      data-palette={content.appearance.defaultPalette}
      data-font={content.appearance.defaultFont}
      data-theme={initialTheme}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootstrapScript }} />
      </head>
      <body>
        <AppearanceSync defaults={content.appearance} />
        <FrontendShell content={content} isAdmin={isAdmin}>
          {children}
        </FrontendShell>
      </body>
    </html>
  );
}
