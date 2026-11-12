'use client';

import { Button, buttonClasses } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Globe, Mail, Phone, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

export interface MaskedContact {
  person: string | null;
  phoneMasked: string | null;
  emailMasked: string | null;
}

/**
 * "Contact Supplier": masked details for everyone; a signed-in buyer gets the full phone and
 * email (the API logs the view as a lead for the supplier, at most once a day).
 */
export function ContactSupplier({
  companySlug,
  productId,
  contact,
  signedIn,
  loginHref,
  variant = 'neutral',
}: {
  companySlug: string;
  productId?: string;
  contact: MaskedContact;
  signedIn: boolean;
  loginHref: string;
  variant?: 'neutral' | 'primary';
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const reveal = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/companies/{slug}/contact', {
          params: { path: { slug: companySlug } },
          body: productId ? { productId } : {},
        }),
      ),
  });

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && signedIn && reveal.isIdle) reveal.mutate();
  };

  const full = reveal.data;
  return (
    <div>
      <Button
        fullWidth
        variant={variant}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        leftIcon={<Phone aria-hidden="true" className="size-4" />}
      >
        Contact Supplier
      </Button>
      <div
        id={panelId}
        hidden={!open}
        aria-live="polite"
        aria-busy={reveal.isPending}
        className="mt-3 rounded-card p-4 text-sm shadow-neu-inset"
      >
        {full ? (
          <ul className="flex flex-col gap-2">
            {full.person ? (
              <li className="flex items-center gap-2">
                <UserRound aria-hidden="true" className="size-4 text-teal" />
                {full.person}
              </li>
            ) : null}
            {full.phone ? (
              <li className="flex items-center gap-2">
                <Phone aria-hidden="true" className="size-4 text-teal" />
                <a href={`tel:${full.phone}`} className="font-medium text-brand-strong underline">
                  {full.phone}
                </a>
              </li>
            ) : null}
            {full.email ? (
              <li className="flex items-center gap-2">
                <Mail aria-hidden="true" className="size-4 text-teal" />
                <a
                  href={`mailto:${full.email}`}
                  className="break-all font-medium text-brand-strong underline"
                >
                  {full.email}
                </a>
              </li>
            ) : null}
            {full.website ? (
              <li className="flex items-center gap-2">
                <Globe aria-hidden="true" className="size-4 text-teal" />
                <a
                  href={full.website}
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="break-all text-brand-strong underline"
                >
                  {full.website.replace(/^https?:\/\//, '')}
                </a>
              </li>
            ) : null}
            {!full.phone && !full.email ? (
              <li className="text-muted">
                This supplier has not listed a phone or email. Send an enquiry instead.
              </li>
            ) : null}
          </ul>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {contact.person ? (
                <li className="flex items-center gap-2">
                  <UserRound aria-hidden="true" className="size-4 text-teal" />
                  {contact.person}
                </li>
              ) : null}
              {contact.phoneMasked ? (
                <li className="flex items-center gap-2">
                  <Phone aria-hidden="true" className="size-4 text-teal" />
                  <span>
                    <span className="sr-only">Phone, partly hidden: </span>
                    {contact.phoneMasked}
                  </span>
                </li>
              ) : null}
              {contact.emailMasked ? (
                <li className="flex items-center gap-2">
                  <Mail aria-hidden="true" className="size-4 text-teal" />
                  <span>
                    <span className="sr-only">Email, partly hidden: </span>
                    {contact.emailMasked}
                  </span>
                </li>
              ) : null}
            </ul>
            {signedIn ? (
              reveal.isPending ? (
                <p className="mt-3 text-muted">Getting contact details…</p>
              ) : reveal.isError ? (
                <div className="mt-3 flex flex-col items-start gap-2">
                  <p role="alert" className="text-danger-strong">
                    {errorMessage(reveal.error)}
                  </p>
                  <Button size="sm" onClick={() => reveal.mutate()}>
                    Try again
                  </Button>
                </div>
              ) : null
            ) : (
              <>
                <p className="mt-3 text-muted">Sign in to see the full phone number and email.</p>
                <Link
                  href={loginHref}
                  className={buttonClasses({ variant: 'primary', size: 'sm', className: 'mt-3' })}
                >
                  Sign in to view
                </Link>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
