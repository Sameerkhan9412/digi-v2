import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTemplate } from '@/components/sites/registry';
import { liveSite } from '@/lib/sites/data';

interface Props {
  params: Promise<{ host: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await liveSite((await params).host);
  if (!site) return {};
  return {
    title: 'Gallery',
    description: `Photos of ${site.profile.name}'s products and work.`,
    alternates: { canonical: '/gallery' },
  };
}

/** Optional gallery: the theme's extra photos, then product photos. */
export default async function SiteGalleryPage({ params }: Props) {
  const site = await liveSite((await params).host);
  if (!site) return null;
  if (!site.theme.gallery || site.gallery.length === 0) notFound();
  const t = getTemplate(site.template, site.version);
  return (
    <div className={t.section}>
      <t.Heading as="h1" title="Gallery" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {site.gallery.map((item, index) => (
          <li key={`${item.image.url}-${index}`}>
            <figure className="flex flex-col gap-2">
              <div className="relative aspect-square overflow-hidden rounded-control bg-white">
                <Image
                  src={item.image.card}
                  alt={item.image.alt ?? item.caption ?? ''}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                  className="object-cover"
                />
              </div>
              {item.caption ? (
                <figcaption className="text-sm text-teal">{item.caption}</figcaption>
              ) : null}
            </figure>
          </li>
        ))}
      </ul>
    </div>
  );
}
