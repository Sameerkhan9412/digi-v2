import { type ImageVariants } from '@digimart/shared';

const VARIANTS = {
  thumb: 'c_fill,g_auto,w_200,h_200,f_auto,q_auto',
  card: 'c_fill,g_auto,w_480,h_480,f_auto,q_auto',
  full: 'c_limit,w_1600,h_1600,f_auto,q_auto',
} as const;

/**
 * Builds size variants from a Cloudinary delivery URL by inserting a transformation after
 * `/upload/`, so web and Android never resize images themselves. Existing transformations in
 * the stored URL are kept (chained after ours). Non-Cloudinary URLs are returned unchanged.
 */
export function toImage(url: string, alt: string | null = null): ImageVariants {
  const marker = '/image/upload/';
  const index = url.indexOf(marker);
  if (!url.startsWith('https://res.cloudinary.com/') || index === -1) {
    return { url, thumb: url, card: url, full: url, alt };
  }
  const head = url.slice(0, index + marker.length);
  const tail = url.slice(index + marker.length);
  const variant = (t: string) => `${head}${t}/${tail}`;
  return {
    url,
    thumb: variant(VARIANTS.thumb),
    card: variant(VARIANTS.card),
    full: variant(VARIANTS.full),
    alt,
  };
}

export function toImageOrNull(
  url: string | null | undefined,
  alt: string | null = null,
): ImageVariants | null {
  return url ? toImage(url, alt) : null;
}
