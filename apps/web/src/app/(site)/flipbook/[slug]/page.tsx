import { Badge } from '@digimart/ui';
import { BadgeCheck, Building2, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FlipbookViewer } from '@/components/flipbook/viewer';
import { getPublicFlipbook } from '@/lib/flipbook';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const book = await getPublicFlipbook(slug);
  if (!book) return { title: 'Flipbook not found' };
  const cover = book.pages.find((p) => p.type === 'cover');
  return {
    title: `${book.title} – ${book.company.name}`,
    description: `Browse the ${book.company.name} catalogue as an interactive flipbook on Digimart 360.`,
    alternates: { canonical: `/flipbook/${slug}` },
    openGraph: {
      title: `${book.title} – ${book.company.name}`,
      type: 'website',
      ...(cover?.type === 'cover' && cover.image ? { images: [cover.image.url] } : {}),
    },
  };
}

export default async function FlipbookPage({ params }: Props) {
  const { slug } = await params;
  const book = await getPublicFlipbook(slug);
  if (!book) notFound();
  const where = [book.company.city, book.company.state].filter(Boolean).join(', ');
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-navy">{book.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-teal">
            <span className="inline-flex items-center gap-1">
              <Building2 aria-hidden="true" className="size-4" />
              {book.company.name}
            </span>
            {where ? (
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden="true" className="size-4" />
                {where}
              </span>
            ) : null}
            {book.company.isVerified ? (
              <Badge variant="success">
                <BadgeCheck aria-hidden="true" className="size-3.5" /> Verified
              </Badge>
            ) : null}
          </p>
        </div>
        <Link
          href={`/company/${book.company.slug}`}
          className="text-sm font-medium text-brand-strong underline"
        >
          View company profile
        </Link>
      </header>
      <FlipbookViewer
        pages={book.pages}
        config={book.config}
        company={book.company}
        products={book.products}
      />
    </div>
  );
}
