import { Badge, Card } from '@digimart/ui';
import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminHeader, DetailList } from '@/components/admin/list-chrome';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { CompletenessMeter } from '@/components/seller/completeness-meter';
import { getAdminCompany, getAdminCompanyBilling } from '@/lib/admin';
import { CREDIT_REASON_LABEL } from '@/lib/billing-format';
import { businessTypeLabel, formatDate } from '@/lib/format';
import { CompanyBadges, CompanyModeration } from './company-controls';
import { CreditsForm } from './credits-form';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const company = await getAdminCompany((await params).id);
  return { title: company?.name ?? 'Seller' };
}

export default async function AdminSellerPage({ params }: Props) {
  const { id } = await params;
  const [company, { billing, credits }] = await Promise.all([
    getAdminCompany(id),
    getAdminCompanyBilling(id),
  ]);
  if (!company) notFound();

  const products = company.productsByStatus;
  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/sellers" className="text-sm text-teal hover:text-navy">
        ← All sellers
      </Link>
      <div className="flex flex-wrap items-start gap-4">
        {company.logo ? (
          <span className="relative size-16 shrink-0 overflow-hidden rounded-control bg-white shadow-neu-inset">
            <Image
              src={company.logo.thumb}
              alt=""
              fill
              unoptimized
              sizes="64px"
              className="object-contain p-1"
            />
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <AdminHeader
            title={company.name}
            description={`${businessTypeLabel(company.businessType)} · ${company.city}, ${company.state} · joined ${formatDate(company.createdAt)}`}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge kind="company" status={company.status} />
            {company.isVerified ? <Badge variant="verified" /> : null}
            {company.gstVerified ? <Badge variant="gst" /> : null}
            {company.isPremium ? <Badge variant="premium" /> : null}
            {company.isExporter ? <Badge variant="exporter" /> : null}
            {company.status === 'APPROVED' ? (
              <Link
                href={`/company/${company.slug}`}
                className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
              >
                Public profile <ExternalLink aria-hidden="true" className="size-3.5" />
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          <Card elevation="raised-sm" className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">Moderation</h2>
            {company.statusReason ? (
              <p className="rounded-control bg-surface p-3 text-sm shadow-neu-inset">
                <span className="font-semibold">Last reason given:</span> {company.statusReason}
                {company.reviewedAt ? (
                  <span className="text-muted"> ({formatDate(company.reviewedAt)})</span>
                ) : null}
              </p>
            ) : null}
            <CompanyModeration id={company.id} status={company.status} />
            <p className="text-xs text-muted">
              The seller is notified by email and in-app. Every decision is kept in the{' '}
              <Link
                href={`/admin/activity?entityType=company&entityId=${company.id}`}
                className="underline"
              >
                activity log
              </Link>
              .
            </p>
          </Card>

          <Card elevation="raised-sm">
            <h2 className="mb-2 text-lg font-semibold">Business details</h2>
            <DetailList
              items={[
                ['GSTIN', company.gstNumber],
                ['PAN', company.panNumber],
                ['IEC', company.iecCode],
                ['Year established', company.yearEstablished],
                ['Employees', company.employeeCount],
                ['Annual turnover', company.annualTurnover],
                [
                  'Exports to',
                  company.isExporter ? company.exportCountries.join(', ') || 'Exporter' : null,
                ],
                ['Website', company.website],
              ]}
            />
          </Card>

          <Card elevation="raised-sm">
            <h2 className="mb-2 text-lg font-semibold">Contact</h2>
            <DetailList
              items={[
                ['Owner account', `${company.owner.name ?? ''} <${company.owner.email}>`],
                ['Contact person', company.contactPerson],
                ['Business email', company.email],
                ['Phone', company.phone],
                [
                  'Address',
                  [company.address, company.city, company.state, company.pincode]
                    .filter(Boolean)
                    .join(', '),
                ],
              ]}
            />
            {company.owner.isBlocked ? (
              <p className="mt-3">
                <Badge variant="danger">Owner account is blocked</Badge>
              </p>
            ) : null}
          </Card>

          {company.about ? (
            <Card elevation="raised-sm">
              <h2 className="mb-2 text-lg font-semibold">About</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed">{company.about}</p>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          <Card elevation="raised-sm">
            <h2 className="mb-4 text-lg font-semibold">Badges</h2>
            <CompanyBadges
              id={company.id}
              hasGstin={Boolean(company.gstNumber)}
              initial={{
                isVerified: company.isVerified,
                gstVerified: company.gstVerified,
                isPremium: company.isPremium,
              }}
            />
          </Card>
          <Card elevation="raised-sm">
            <h2 className="mb-2 text-lg font-semibold">Listings</h2>
            <DetailList
              items={[
                ['Live', products.ACTIVE],
                ['In review', products.PENDING],
                ['Rejected', products.REJECTED],
                ['Drafts', products.DRAFT],
                ['Enquiries received', company.enquiryCount],
              ]}
            />
            <Link
              href={`/admin/products?companyId=${company.id}`}
              className="mt-3 inline-block text-sm font-semibold text-brand-strong hover:underline"
            >
              See this seller’s products →
            </Link>
          </Card>
          <Card elevation="raised-sm" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Plan &amp; credits</h2>
            {billing ? (
              <DetailList
                items={[
                  ['Plan', billing.plan.name],
                  [
                    'Until',
                    billing.subscription
                      ? `${formatDate(billing.subscription.endsAt)} (${billing.subscription.daysLeft} days)`
                      : null,
                  ],
                  [
                    'Renewal',
                    billing.renewal
                      ? `${billing.renewal.planName} from ${formatDate(billing.renewal.startsAt)}`
                      : null,
                  ],
                  ['Products', `${billing.usage.products.used} of ${billing.usage.products.limit}`],
                  ['Lead credits', billing.credits.balance],
                ]}
              />
            ) : null}
            {credits && credits.transactions.length > 0 ? (
              <ul className="divide-y divide-edge/60 text-xs">
                {credits.transactions.slice(0, 5).map((row) => (
                  <li key={row.id} className="flex justify-between gap-2 py-1.5">
                    <span className="text-teal">
                      {CREDIT_REASON_LABEL[row.reason]}
                      {row.note ? ` · ${row.note}` : ''}
                    </span>
                    <span className={row.amount > 0 ? 'text-brand-strong' : 'text-danger-strong'}>
                      {row.amount > 0 ? `+${row.amount}` : row.amount}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <CreditsForm companyId={company.id} />
            <Link
              href={`/admin/payments?companyId=${company.id}`}
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              See this seller’s payments →
            </Link>
          </Card>
          <Card elevation="raised-sm">
            <CompletenessMeter completeness={company.completeness} compact />
          </Card>
        </div>
      </div>
    </div>
  );
}
