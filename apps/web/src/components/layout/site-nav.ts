/** Navigation shared by the navbar, mobile drawer, bottom bar and footer. */

export const SEARCH_TYPES = [
  { value: 'products', label: 'Products/Services', labelKey: 'searchProducts' },
  { value: 'companies', label: 'Companies', labelKey: 'searchCompanies' },
  { value: 'buy-leads', label: 'Buy Leads', labelKey: 'searchBuyLeads' },
] as const;

export type SearchType = (typeof SEARCH_TYPES)[number]['value'];

export const FOOTER_COLUMNS = [
  {
    title: 'about',
    links: [
      { label: 'aboutUs', href: '/about' },
      { label: 'careers', href: '/careers' },
      { label: 'contact', href: '/contact' },
    ],
  },
  {
    title: 'forBuyers',
    links: [
      { label: 'postRequirement', href: '/post-requirement' },
      { label: 'browseCategories', href: '/categories' },
      { label: 'buyLeads', href: '/buy-leads' },
    ],
  },
  {
    title: 'forSellers',
    links: [
      { label: 'sellOn', href: '/sell' },
      { label: 'plans', href: '/pricing' },
      { label: 'sellerHelp', href: '/help#sellers' },
    ],
  },
  {
    title: 'help',
    links: [
      { label: 'faq', href: '/help' },
      { label: 'terms', href: '/terms' },
      { label: 'privacy', href: '/privacy' },
      { label: 'grievance', href: '/grievance' },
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
