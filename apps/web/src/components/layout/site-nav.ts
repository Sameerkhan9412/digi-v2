/** Navigation shared by the navbar, mobile drawer, bottom bar and footer. */

export const SEARCH_TYPES = [
  { value: 'products', label: 'Products/Services' },
  { value: 'companies', label: 'Companies' },
  { value: 'buy-leads', label: 'Buy Leads' },
] as const;

export type SearchType = (typeof SEARCH_TYPES)[number]['value'];

export const FOOTER_COLUMNS = [
  {
    title: 'About',
    links: [
      { label: 'About Us', href: '/about' },
      { label: 'Careers', href: '/careers' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    title: 'For Buyers',
    links: [
      { label: 'Post Requirement', href: '/post-requirement' },
      { label: 'Browse Categories', href: '/categories' },
      { label: 'Buy Leads', href: '/buy-leads' },
    ],
  },
  {
    title: 'For Sellers',
    links: [
      { label: 'Sell on Digimart 360', href: '/sell' },
      { label: 'Membership Plans', href: '/pricing' },
      { label: 'Seller Help', href: '/help#sellers' },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'FAQ', href: '/help' },
      { label: 'Terms of Use', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Grievance Officer', href: '/grievance' },
    ],
  },
] as const;

/**
 * Official social profiles. Left empty until the accounts exist: the footer hides the row
 * rather than linking to placeholder pages.
 */
export const SOCIAL_LINKS: { label: string; href: string }[] = [];

export const TOP_CITIES = [
  'Delhi',
  'Mumbai',
  'Ahmedabad',
  'Surat',
  'Ludhiana',
  'Chennai',
  'Kolkata',
  'Bengaluru',
  'Jaipur',
  'Pune',
];
