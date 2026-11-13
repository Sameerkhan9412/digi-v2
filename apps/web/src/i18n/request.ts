import { isLocale, pickLocale } from '@digimart/shared';
import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE } from './config';

/**
 * The visitor's language (ADR-0023): the saved choice, else their browser's preference, else
 * English. No URL prefix, so routes, the seller-site rewrite and existing links are unchanged.
 */
export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : pickLocale((await headers()).get('accept-language'));
  const messages = (await import(`../../messages/${locale}.json`)) as { default: object };
  return { locale, messages: messages.default, timeZone: 'Asia/Kolkata' };
});
