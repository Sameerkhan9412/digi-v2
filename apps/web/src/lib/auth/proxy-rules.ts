/**
 * Which API routes the browser may reach through the BFF proxy (`/api/bff/api/v1/...`).
 *
 * The proxy attaches the httpOnly access token, so it must never reach routes whose
 * responses carry tokens (`/auth/*`); those keep their dedicated route handlers. Everything
 * else is an explicit allow-list of resource prefixes and methods (ADR-0011). The API still
 * enforces authentication, roles and ownership on every call.
 */
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const RULES: { pattern: RegExp; methods: Method[] }[] = [
  { pattern: /^threads(\/unread-count|\/[\w-]+(\/messages)?)?$/, methods: ['GET', 'POST'] },
  {
    pattern: /^notifications(\/unread-count|\/read-all|\/preferences|\/[\w-]+\/read)?$/,
    methods: ['GET', 'POST', 'PUT'],
  },
  {
    pattern: /^users\/me\/saved(\/ids|\/(products|companies)\/[\w-]+)?$/,
    methods: ['GET', 'PUT', 'DELETE'],
  },
  { pattern: /^enquiries$/, methods: ['POST'] },
  { pattern: /^requirements$/, methods: ['POST'] },
  { pattern: /^companies\/[\w-]+\/contact$/, methods: ['POST'] },
  // View beacons (ADR-0016): via the BFF so the seller's own views can be told apart.
  { pattern: /^(products|companies)\/[\w-]+\/views$/, methods: ['POST'] },
  { pattern: /^buyer\/(requirements|quotations|enquiries)(\/[\w-]+)?$/, methods: ['GET', 'PATCH'] },
  { pattern: /^quotations\/[\w-]+$/, methods: ['GET', 'PATCH'] },
  { pattern: /^buy-leads\/[\w-]+(\/unlock)?$/, methods: ['GET', 'POST'] },
  { pattern: /^media\/sign$/, methods: ['POST'] },
  // Seller workspace. Creating a company is not proxied: its response carries a new access
  // token, so it goes through /api/seller/onboard, which stores it in the httpOnly cookie.
  { pattern: /^seller\/(company|overview|categories)$/, methods: ['GET', 'PATCH'] },
  { pattern: /^seller\/analytics$/, methods: ['GET'] },
  {
    pattern: /^seller\/products(\/[\w-]+(\/duplicate)?)?$/,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
  // Bulk upload (ADR-0022): the browser reads the spreadsheet and posts JSON rows.
  { pattern: /^seller\/products\/import$/, methods: ['POST'] },
  // The same products as rows, to edit and upload again (ADR-0025).
  { pattern: /^seller\/product-export$/, methods: ['GET'] },
  { pattern: /^seller\/(enquiries|quotations|leads)(\/[\w-]+)?$/, methods: ['GET', 'PATCH'] },
  { pattern: /^quotations$/, methods: ['POST'] },
  // Billing (ADR-0014). The Razorpay webhook goes to the API directly, never through here.
  { pattern: /^payments\/orders$/, methods: ['POST'] },
  { pattern: /^payments\/[\w-]+(\/verify)?$/, methods: ['GET', 'POST'] },
  { pattern: /^seller\/(billing|credits|invoices|payments)$/, methods: ['GET'] },
  { pattern: /^seller\/invoices\/[\w-]+\/pdf$/, methods: ['GET'] },
  { pattern: /^seller\/products\/[\w-]+\/feature$/, methods: ['POST'] },
  // My Website editor and custom domains (ADR-0018, ADR-0019).
  {
    pattern: /^seller\/site(\/(publish|unpublish|domain\/verify))?$/,
    methods: ['GET', 'PATCH', 'POST'],
  },
  { pattern: /^seller\/site\/domain$/, methods: ['POST', 'DELETE'] },
  // One-time ticket for the live-updates socket (ADR-0021).
  { pattern: /^realtime\/ticket$/, methods: ['POST'] },
  // Smart TeleCRM (ADR-0029): deeper paths than the generic admin rule, e.g. admin/crm/leads/ID/calls.
  { pattern: /^admin\/crm(\/[\w-]+){1,4}$/, methods: ['GET', 'POST', 'PATCH'] },
  // Admin panel (ADR-0012). The API re-checks the ADMIN role against the database on every call.
  { pattern: /^admin(\/[\w-]+){1,3}$/, methods: ['GET', 'POST', 'PATCH', 'DELETE'] },
];

/**
 * Next.js cache tags to revalidate after a successful admin write, so public pages show the
 * change at once instead of after their 1–5 minute cache (ADR-0012). `path` is the API path
 * after `/api/v1/`, e.g. `admin/pages/about`.
 */
export function adminRevalidationTags(path: string): string[] {
  const [scope, resource, id] = path.split('/');
  if (scope !== 'admin' || !resource) return [];
  switch (resource) {
    case 'companies':
    case 'users': // blocking can suspend a company
      return ['home', 'companies', 'products', 'search', 'categories'];
    case 'products':
      return ['home', 'products', 'companies', 'search', 'categories'];
    case 'categories':
      return ['categories', 'home', 'products', 'search'];
    case 'banners':
    case 'brands':
    case 'testimonials':
    case 'stats':
      return ['home'];
    case 'faqs':
      return ['faqs'];
    case 'plans':
    case 'credit-packs':
      return ['pricing'];
    case 'pages':
      return id ? [`page:${id}`] : [];
    case 'requirements':
      return ['buy-leads', 'home', 'search'];
    case 'reviews':
      return ['reviews', 'products', 'companies'];
    default:
      return [];
  }
}

/**
 * Maps the proxied path segments (`['api', 'v1', 'threads', 'abc', 'messages']`) to the API
 * path (`/api/v1/threads/abc/messages`) when the method is allowed, else null.
 */
export function resolveProxyPath(segments: string[], method: string): string | null {
  const [api, version, ...rest] = segments;
  if (api !== 'api' || version !== 'v1' || rest.length === 0) return null;
  if (rest.some((segment) => segment === '' || segment === '.' || segment === '..')) return null;
  const path = rest.join('/');
  const rule = RULES.find((candidate) => candidate.pattern.test(path));
  if (!rule || !rule.methods.includes(method as Method)) return null;
  return `/api/v1/${rest.map(encodeURIComponent).join('/')}`;
}
