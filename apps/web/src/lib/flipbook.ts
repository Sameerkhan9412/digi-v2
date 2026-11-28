import { type FlipbookPage, parseStoredPages, type PublicFlipbook } from '@digimart/shared';
import type { Schemas } from '@digimart/api-client';
import { serverApi } from './api';

export type PublicFlipbookData = Omit<Schemas['PublicFlipbook'], 'pages'> & {
  pages: FlipbookPage[];
};

/** A published flipbook, or null when there is none (404). Cached for a minute. */
export async function getPublicFlipbook(slug: string): Promise<PublicFlipbookData | null> {
  const result = await serverApi({
    next: { revalidate: 60, tags: ['flipbooks', `flipbook:${slug}`] },
  }).GET('/api/v1/flipbooks/{slug}', { params: { path: { slug } } });
  if (result.data) {
    const data = result.data.data as PublicFlipbook;
    return { ...result.data.data, pages: parseStoredPages(data.pages) };
  }
  if (result.response.status === 404) return null;
  throw new Error(`Flipbook API answered ${result.response.status}`);
}
