import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FlipbookViewer } from '@/components/flipbook/viewer';
import { getPublicFlipbook } from '@/lib/flipbook';

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: 'Flipbook', robots: { index: false, follow: false } };

/** The flipbook alone, for an iframe on the exporter's own website. */
export default async function FlipbookEmbedPage({ params }: Props) {
  const { slug } = await params;
  const book = await getPublicFlipbook(slug);
  if (!book) notFound();
  return (
    <div className="h-screen w-full bg-surface p-2">
      <FlipbookViewer
        embed
        pages={book.pages}
        config={book.config}
        company={book.company}
        products={book.products}
      />
    </div>
  );
}
