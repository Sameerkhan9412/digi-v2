import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import type { MetadataRoute } from 'next';

/** Web app manifest (ADR-0023): lets phones install the marketplace to the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${APP_NAME} – ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description:
      'Find verified manufacturers, exporters and suppliers across India. Post your requirement and get quotes.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#E8EEF1',
    theme_color: '#E8EEF1',
    categories: ['business', 'shopping'],
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Post Requirement', url: '/post-requirement' },
      { name: 'Messages', url: '/messages' },
      { name: 'Buy Leads', url: '/buy-leads' },
    ],
  };
}
