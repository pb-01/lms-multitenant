import type { ReactNode } from 'react';
import SiteHeader from '@/components/site-header';
import './globals.css';

export const metadata = {
  title: 'Multi-tenant LMS',
  description:
    'Learning management platform with per-tenant branding and Microsoft Entra SSO.'
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <main className="app-shell">{children}</main>
      </body>
    </html>
  );
}
