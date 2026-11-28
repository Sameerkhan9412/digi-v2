/**
 * Notifications carry the web path of what they are about (e.g. /messages/abc). The app has its
 * own routes, so this maps a web path to the screen that shows the same thing.
 */
export function linkToRoute(link: string | null | undefined): string {
  if (!link) return '/messages';
  const path = link.split('?')[0] ?? '';

  // A conversation: seller enquiry pages and message threads share the same id.
  const thread = /^\/(?:messages|seller\/enquiries)\/([^/]+)$/.exec(path);
  if (thread?.[1]) return `/thread/${thread[1]}`;

  if (path === '/seller' || path.startsWith('/seller/')) return '/seller';
  if (path === '/messages' || path.startsWith('/buyer/quotations')) return '/messages';
  return '/messages';
}
