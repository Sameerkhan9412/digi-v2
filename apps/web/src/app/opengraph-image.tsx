import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import { ImageResponse } from 'next/og';

export const alt = `${APP_NAME} – ${APP_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Default Open Graph image: the real logo file on the neumorphic surface (never redrawn). */
export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'public', 'logo.png'));
  const logoSrc = `data:image/png;base64,${logo.toString('base64')}`;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#E8EEF1',
        gap: 48,
      }}
    >
      <div
        style={{
          display: 'flex',
          background: '#FFFFFF',
          borderRadius: 9999,
          padding: '32px 72px',
          boxShadow: '16px 16px 32px #C5D0D6, -16px -16px 32px #FFFFFF',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs <img> */}
        <img src={logoSrc} width={640} height={218} alt="" />
      </div>
      <div style={{ display: 'flex', fontSize: 40, color: '#003C48', fontWeight: 600 }}>
        Verified suppliers · Quick quotes · Pan-India
      </div>
    </div>,
    size,
  );
}
