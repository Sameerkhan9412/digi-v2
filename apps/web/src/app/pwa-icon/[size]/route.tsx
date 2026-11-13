import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { type NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-static';

const SIZES: Record<string, { px: number; logo: number }> = {
  '192': { px: 192, logo: 150 },
  '512': { px: 512, logo: 400 },
  // Maskable icons are cropped to a circle or squircle: keep the logo inside the 80% safe zone.
  maskable: { px: 512, logo: 300 },
};

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

/** App icons: the real logo file centred on the neumorphic surface (never redrawn). */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ size: string }> },
) {
  const spec = SIZES[(await params).size];
  if (!spec) return new NextResponse(null, { status: 404 });
  const logo = await readFile(join(process.cwd(), 'public', 'logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#E8EEF1',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs <img> */}
      <img src={src} width={spec.logo} height={Math.round((spec.logo * 87) / 256)} alt="" />
    </div>,
    { width: spec.px, height: spec.px },
  );
}
