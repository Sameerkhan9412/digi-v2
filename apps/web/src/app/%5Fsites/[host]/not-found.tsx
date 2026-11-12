import { buttonClasses } from '@digimart/ui';
import Link from 'next/link';

/** A missing page on a seller's site, inside the site's own header and footer. */
export default function SiteNotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
      <p className="font-heading text-6xl font-semibold text-brand-strong">404</p>
      <h1 className="font-heading text-2xl font-semibold">This page is not here</h1>
      <p className="text-teal">The product may have been removed or the link may be mistyped.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/products" className={buttonClasses({ variant: 'primary' })}>
          See our products
        </Link>
        <Link href="/contact" className={buttonClasses({ variant: 'neutral' })}>
          Contact us
        </Link>
      </div>
    </div>
  );
}
