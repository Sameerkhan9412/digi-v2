'use client';

import { Button, Card, useToast } from '@digimart/ui';
import { Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Link, embed code and a printable QR code for a published flipbook. */
export function SharePanel({ origin, path }: { origin: string; path: string }) {
  const toast = useToast();
  const url = `${origin}${path}`;
  const embed = `<iframe src="${url}/embed" title="Product catalogue" width="100%" height="640" style="border:0;max-width:1100px" allow="fullscreen" loading="lazy"></iframe>`;
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import('qrcode').then(async ({ toDataURL }) => {
      const data = await toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: 'M' });
      if (!cancelled) setQr(data);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ title: `${what} copied`, variant: 'success' });
    } catch {
      toast.show({ title: 'Copy failed. Select the text and copy it yourself.', variant: 'error' });
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <h2 className="text-lg font-semibold text-navy">Share your flipbook</h2>
      <div className="grid gap-5 md:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <p className="text-sm font-medium text-navy">Link</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-control bg-surface px-3 py-2 text-sm shadow-neu-inset">
                {url}
              </code>
              <Button
                size="sm"
                variant="neutral"
                leftIcon={<Copy className="size-4" />}
                onClick={() => void copy(url, 'Link')}
              >
                Copy
              </Button>
            </div>
          </div>
          <div>
            <p className="text-sm font-medium text-navy">Embed on your website</p>
            <textarea
              readOnly
              value={embed}
              rows={3}
              aria-label="Embed code"
              className="mt-1 w-full rounded-control bg-surface p-3 font-mono text-xs shadow-neu-inset"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              size="sm"
              variant="neutral"
              className="mt-2"
              leftIcon={<Copy className="size-4" />}
              onClick={() => void copy(embed, 'Embed code')}
            >
              Copy embed code
            </Button>
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qr}
              alt="QR code that opens the flipbook"
              width={160}
              height={160}
              className="rounded-control bg-white p-1"
            />
          ) : (
            <div className="size-40 animate-pulse rounded-control bg-edge" />
          )}
          {qr ? (
            <a
              href={qr}
              download="flipbook-qr.png"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong underline"
            >
              <Download aria-hidden="true" className="size-4" /> Download QR
            </a>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
