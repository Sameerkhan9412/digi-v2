import { APP_NAME } from '@digimart/shared';
import { buttonClasses } from '@digimart/ui';
import { Construction, Globe2 } from 'lucide-react';
import Image from 'next/image';
import type { SiteResolution } from '@/lib/sites/data';

/**
 * Shown instead of a seller's site when it is not live (unpublished, plan expired, company
 * suspended) or when no site is connected to the host. Friendly to visitors, never indexed,
 * and it keeps buyers moving: where possible it links to the seller's marketplace profile.
 */
export function SitePlaceholder({
  site,
  host,
  profileUrl,
  marketplaceUrl,
}: {
  site: SiteResolution | null;
  host: string;
  profileUrl: string | null;
  marketplaceUrl: string;
}) {
  const known = site && site.state !== 'SUSPENDED';
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-16 text-center outline-none"
    >
      <span
        aria-hidden="true"
        className="flex size-20 items-center justify-center rounded-full text-brand-strong shadow-neu-raised [&>svg]:size-9"
      >
        {known ? <Construction /> : <Globe2 />}
      </span>
      {known ? (
        <>
          <h1 className="font-heading text-3xl font-semibold">{site.company.name}</h1>
          <p className="max-w-md text-lg text-teal">
            Our website is being updated and will be back soon. You can still see our products and
            send us an enquiry on {APP_NAME}.
          </p>
          {profileUrl ? (
            <a href={profileUrl} className={buttonClasses({ variant: 'accent' })}>
              Visit us on {APP_NAME}
            </a>
          ) : null}
        </>
      ) : (
        <>
          <h1 className="font-heading text-3xl font-semibold">This website is not available</h1>
          <p className="max-w-md text-lg text-teal">
            There is no website at <span className="font-semibold text-navy">{host}</span> right
            now. Find verified manufacturers, exporters and suppliers on {APP_NAME}.
          </p>
          <a href={marketplaceUrl} className={buttonClasses({ variant: 'primary' })}>
            Go to {APP_NAME}
          </a>
        </>
      )}
      <a href={marketplaceUrl} className="mt-6 opacity-80 hover:opacity-100">
        <Image src="/logo.png" alt={APP_NAME} width={120} height={40} className="h-10 w-auto" />
      </a>
    </main>
  );
}
