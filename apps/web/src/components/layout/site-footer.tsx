import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import Link from 'next/link';
import { Logo } from './logo';
import { NewsletterForm } from './newsletter-form';
import { FOOTER_COLUMNS, SOCIAL_LINKS, TOP_CITIES } from './site-nav';

/** Footer: an inset neumorphic panel at the page bottom. */
export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="mx-auto mt-16 max-w-7xl px-4 pb-24 md:pb-8 lg:px-6">
      <div className="rounded-card px-6 py-10 shadow-neu-inset sm:px-10">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_2fr]">
          <div className="flex flex-col gap-4">
            <Logo className="self-start" />
            <p className="max-w-sm text-sm text-teal">
              {APP_TAGLINE}. India&apos;s B2B marketplace connecting buyers with verified
              manufacturers, exporters and wholesalers.
            </p>
            <NewsletterForm />
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {FOOTER_COLUMNS.map((column) => (
              <nav key={column.title} aria-labelledby={`footer-${column.title}`}>
                <h2 id={`footer-${column.title}`} className="text-sm font-semibold text-navy">
                  {column.title}
                </h2>
                <ul className="mt-3 flex flex-col gap-2">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-sm text-teal hover:text-brand-strong hover:underline"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <nav aria-labelledby="footer-cities" className="mt-10 border-t border-shadow-dark pt-6">
          <h2 id="footer-cities" className="text-sm font-semibold text-navy">
            Suppliers by city
          </h2>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {TOP_CITIES.map((city) => (
              <li key={city}>
                <Link
                  href={`/search?type=companies&city=${encodeURIComponent(city)}`}
                  className="text-sm text-teal hover:text-brand-strong hover:underline"
                >
                  {city}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-8 flex flex-col gap-3 border-t border-shadow-dark pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {APP_NAME}. All rights reserved.
          </p>
          {SOCIAL_LINKS.length > 0 ? (
            <ul className="flex gap-4">
              {SOCIAL_LINKS.map((social) => (
                <li key={social.href}>
                  <a
                    href={social.href}
                    rel="noopener noreferrer"
                    target="_blank"
                    className="text-teal hover:text-brand-strong"
                  >
                    {social.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
