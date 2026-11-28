import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FlipbookEditor } from '@/components/seller/flipbook-editor/editor';
import { getServerEnv } from '@/lib/env';
import { getSellerFlipbook } from '@/lib/seller';

export const metadata: Metadata = { title: 'Flipbook' };

export default async function SellerFlipbookPage() {
  const flipbook = await getSellerFlipbook();
  if (!flipbook) notFound();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Flipbook</h1>
        <p className="mt-1 text-teal">
          An animated catalogue with page-turn sounds and music. Build it from your products or a
          PDF, then share the link, embed it on your website or print the QR code.
        </p>
      </div>
      <FlipbookEditor initial={flipbook} origin={getServerEnv().NEXT_PUBLIC_SITE_URL} />
    </div>
  );
}
