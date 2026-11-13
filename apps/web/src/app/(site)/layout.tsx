import type { ReactNode } from 'react';
import { RegisterServiceWorker } from '@/components/pwa/register-sw';
import { MobileBottomBar } from '@/components/layout/mobile-bottom-bar';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { getCurrentUser } from '@/lib/auth/session';
import { getServerEnv } from '@/lib/env';
import { RealtimeProvider } from '@/lib/realtime/realtime';

/** Marketplace shell: header, content, footer and the phone bottom bar. */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <RealtimeProvider signedIn={Boolean(user)} apiUrl={getServerEnv().NEXT_PUBLIC_API_URL}>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter />
      <MobileBottomBar signedIn={Boolean(user)} />
      <RegisterServiceWorker />
    </RealtimeProvider>
  );
}
