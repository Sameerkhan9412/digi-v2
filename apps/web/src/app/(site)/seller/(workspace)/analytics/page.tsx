import { EmptyState, StatTile } from '@digimart/ui';
import {
  BarChart3,
  Building2,
  Eye,
  Inbox,
  Phone,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { DailyBars } from '@/components/seller/daily-bars';
import { formatDate } from '@/lib/format';
import { getSellerAnalytics, type SellerAnalytics } from '@/lib/seller';

export const metadata: Metadata = { title: 'Analytics' };

type Metric = keyof SellerAnalytics['totals'];

const METRICS: { key: Metric; label: string; icon: React.ReactNode }[] = [
  { key: 'productViews', label: 'Product views', icon: <Eye /> },
  { key: 'profileViews', label: 'Profile views', icon: <Building2 /> },
  { key: 'contactReveals', label: 'Contact reveals', icon: <Phone /> },
  { key: 'enquiries', label: 'Enquiries', icon: <Inbox /> },
];

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

/** "+12% vs previous 30 days", in words and an icon, never colour alone. */
function Change({ now, before, days }: { now: number; before: number; days: number }) {
  if (before === 0)
    return <>{now > 0 ? `New this period` : `No activity in the previous ${days} days`}</>;
  const pct = Math.round(((now - before) / before) * 100);
  const Icon = pct >= 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden="true" className="size-3.5" />
      {pct >= 0 ? '+' : '−'}
      {Math.abs(pct)}% vs previous {days} days
    </span>
  );
}

/** Seller analytics: daily views, profile views, contact reveals and enquiries; top products. */
export default async function SellerAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { days: raw } = await searchParams;
  const days = raw === '90' ? 90 : 30;
  const data = await getSellerAnalytics(days);
  if (!data) notFound();
  const empty = Object.values(data.totals).every((value) => value === 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Analytics</h1>
          <p className="mt-1 text-sm text-teal">
            {formatDate(data.from)} – {formatDate(data.to)} · Indian time · views counted once per
            visitor per 30 minutes
          </p>
        </div>
        <nav aria-label="Date range" className="flex gap-1 rounded-full p-1 shadow-neu-inset">
          {[30, 90].map((range) => (
            <Link
              key={range}
              href={`/seller/analytics?days=${range}`}
              aria-current={range === days ? 'page' : undefined}
              className={
                range === days
                  ? 'rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-navy shadow-neu-raised-sm'
                  : 'rounded-full px-4 py-1.5 text-sm font-medium text-teal hover:text-navy'
              }
            >
              Last {range} days
            </Link>
          ))}
        </nav>
      </div>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {METRICS.map((metric) => (
          <StatTile
            key={metric.key}
            label={metric.label}
            value={n(data.totals[metric.key])}
            icon={metric.icon}
            hint={
              <Change
                now={data.totals[metric.key]}
                before={data.previous[metric.key]}
                days={days}
              />
            }
          />
        ))}
      </section>

      <section aria-label="Buy leads" className="grid gap-4 sm:grid-cols-2">
        <StatTile
          label="Buy leads matched to you"
          value={n(data.matchedLeads)}
          icon={<Target />}
          hint={
            <Link href="/seller/leads" className="text-brand-strong hover:underline">
              See buy leads
            </Link>
          }
        />
        <StatTile
          label="Response rate"
          value={data.responseRate === null ? '—' : `${data.responseRate}%`}
          icon={<BarChart3 />}
          hint="Enquiries answered within 24 hours (last 90 days). Higher rates rank you higher for new buy leads."
        />
      </section>

      {empty ? (
        <EmptyState
          title="No activity yet"
          description="Views, contact reveals and enquiries appear here day by day once buyers find your products. Complete your profile and add products to get found."
          action={
            <Link
              href="/seller/products/new"
              className="font-medium text-brand-strong hover:underline"
            >
              Add a product
            </Link>
          }
        />
      ) : (
        <>
          <section aria-label="Daily charts" className="grid gap-4 lg:grid-cols-2">
            {METRICS.map((metric) => (
              <DailyBars
                key={metric.key}
                title={`${metric.label} per day`}
                points={data.series.map((p) => ({ date: p.date, value: p[metric.key] }))}
              />
            ))}
          </section>

          <details className="rounded-card p-4 shadow-neu-inset">
            <summary className="cursor-pointer font-medium text-navy">
              Show the numbers as a table
            </summary>
            <div className="mt-3 max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-teal">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Day
                    </th>
                    {METRICS.map((m) => (
                      <th key={m.key} scope="col" className="py-2 pr-4 text-right font-medium">
                        {m.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-shadow-dark">
                  {[...data.series].reverse().map((p) => (
                    <tr key={p.date}>
                      <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                        {formatDate(p.date)}
                      </th>
                      {METRICS.map((m) => (
                        <td key={m.key} className="py-1.5 pr-4 text-right tabular-nums">
                          {n(p[m.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      <section aria-labelledby="top-products" className="flex flex-col gap-3">
        <h2 id="top-products" className="text-lg font-semibold">
          Top products · last {days} days
        </h2>
        {data.topProducts.length === 0 ? (
          <p className="text-sm text-teal">No product views in this period yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-card bg-surface p-2 shadow-neu-raised-sm">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-teal">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2 font-medium">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Product
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Views
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Enquiries
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Enquiry rate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-shadow-dark">
                {data.topProducts.map((product, index) => (
                  <tr key={product.id}>
                    <td className="px-3 py-2 tabular-nums text-teal">{index + 1}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        {product.image ? (
                          <Image
                            src={product.image.thumb}
                            alt=""
                            width={40}
                            height={40}
                            className="size-10 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="size-10 shrink-0 rounded-md shadow-neu-inset"
                          />
                        )}
                        <div className="flex min-w-0 flex-col">
                          <Link
                            href={`/seller/products/${product.id}`}
                            className="truncate font-medium text-navy hover:underline"
                          >
                            {product.name}
                          </Link>
                          {product.status !== 'ACTIVE' ? (
                            <StatusBadge kind="product" status={product.status} />
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(product.views)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(product.enquiries)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {product.views > 0
                        ? `${((product.enquiries / product.views) * 100).toFixed(1)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
