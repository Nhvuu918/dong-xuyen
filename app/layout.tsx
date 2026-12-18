export const dynamic = 'force-dynamic';
export const metadata = { title: 'Đông Xuyên • 东川' };
import type { ReactNode } from 'react';
import './tokens.css';
import './globals.css';
import './frontend-foundation.css';
import './chat.css';
import './wall.css';
import './frontend-workspace.css';
import './frontend-detail.css';
import './frontend-polish.css';
import './frontend-brand.css';
import FrontendShell from './frontend-shell';
import AppearanceSync from './appearance-sync';
import { readPublishedContent } from '../lib/content';
export default async function Layout({ children }: { children: ReactNode }) {
  const content = await readPublishedContent();
  return <html lang="vi" suppressHydrationWarning><body><AppearanceSync defaults={content.appearance} /><FrontendShell content={content}>{children}</FrontendShell></body></html>;
}
