import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getSellerCompany } from '@/lib/seller';
import { CompanyProfileForm } from './company-profile-form';

export const metadata: Metadata = { title: 'Company profile' };

export default async function SellerProfilePage() {
  const company = await getSellerCompany();
  if (!company) notFound();
  const liveProducts = company.completeness.missing.some((m) => m.key === 'products') ? 0 : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Company profile</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-teal">
            <StatusBadge kind="company" status={company.status} />
            {company.status === 'APPROVED' ? (
              <Link
                href={`/company/${company.slug}`}
                className="text-sm font-medium text-brand-strong hover:underline"
              >
                View public profile
              </Link>
            ) : null}
          </p>
        </div>
      </div>
      <CompanyProfileForm company={company} liveProducts={liveProducts} />
    </div>
  );
}
