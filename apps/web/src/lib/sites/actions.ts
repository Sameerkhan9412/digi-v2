'use server';

import { siteEnquirySchema } from '@digimart/shared';
import { headers } from 'next/headers';
import { serverApi } from '../api';
import { classifyHost } from './hosts';
import { getServerEnv } from '../env';

export interface SiteEnquiryState {
  status: 'idle' | 'sent' | 'error';
  message?: string;
  /** First error per field, keyed by input name. */
  fieldErrors?: Record<string, string>;
  /** Submitted values, to refill the form after an error. */
  values?: Record<string, string>;
}

const FIELDS = [
  'productId',
  'name',
  'email',
  'phone',
  'city',
  'quantity',
  'unit',
  'message',
  'website',
];

/**
 * The enquiry form on a seller's site (ADR-0017). The host comes from the request itself, not
 * the form, and the API checks the site is live and the product is the seller's own. The
 * enquiry lands in the seller's Digimart 360 inbox with source=WEBSITE.
 */
export async function sendSiteEnquiry(
  _previous: SiteEnquiryState,
  form: FormData,
): Promise<SiteEnquiryState> {
  const values = Object.fromEntries(
    FIELDS.map((key) => {
      const raw = form.get(key);
      return [key, typeof raw === 'string' ? raw.trim() : ''];
    }).filter(([, v]) => v !== ''),
  ) as Record<string, string>;

  const request = await headers();
  const env = getServerEnv();
  const kind = classifyHost(request.get('host'), {
    siteUrl: env.NEXT_PUBLIC_SITE_URL,
    rootDomain: env.SITES_ROOT_DOMAIN,
  });
  if (kind.kind !== 'site') {
    return { status: 'error', message: 'This form only works on a seller website.', values };
  }

  const parsed = siteEnquirySchema.safeParse({ ...values, host: kind.host });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'message');
      fieldErrors[key] ??= issue.message;
    }
    return {
      status: 'error',
      message: 'Please check the highlighted fields.',
      fieldErrors,
      values,
    };
  }

  const forwarded: Record<string, string> = {};
  const ip = request.get('x-forwarded-for');
  if (ip) forwarded['x-forwarded-for'] = ip;
  const userAgent = request.get('user-agent');
  if (userAgent) forwarded['user-agent'] = userAgent;

  try {
    const result = await serverApi({ cache: 'no-store', headers: forwarded }).POST(
      '/api/v1/sites/enquiries',
      { body: parsed.data },
    );
    if (result.data) return { status: 'sent' };
    const status = result.response.status;
    return {
      status: 'error',
      values,
      message:
        status === 429
          ? 'You have sent several enquiries in a short time. Please wait a minute and try again.'
          : status === 404
            ? 'This website cannot take enquiries right now. Please call or email us instead.'
            : 'We could not send your enquiry. Please try again.',
    };
  } catch {
    return {
      status: 'error',
      values,
      message: 'We could not send your enquiry. Please try again in a moment.',
    };
  }
}
