import type { EnquiryViewer, SimilarSupplier } from '@/components/leads/enquiry-dialog';
import type { CurrentUser } from './auth/session';
import type { ProductCard } from './catalog';

export function enquiryViewer(user: CurrentUser | null): EnquiryViewer | null {
  return user ? { name: user.name, email: user.email, phone: user.phone } : null;
}

/** Up to three other suppliers (one product each) for the enquiry success state. */
export function similarSuppliers(
  products: ProductCard[],
  excludeCompanyId: string,
  max = 3,
): SimilarSupplier[] {
  const seen = new Set([excludeCompanyId]);
  const suppliers: SimilarSupplier[] = [];
  for (const product of products) {
    if (seen.has(product.company.id)) continue;
    seen.add(product.company.id);
    suppliers.push({
      name: product.company.name,
      meta: `${product.company.city} · ${product.name}`,
      href: `/product/${product.slug}?enquire=1`,
    });
    if (suppliers.length === max) break;
  }
  return suppliers;
}
