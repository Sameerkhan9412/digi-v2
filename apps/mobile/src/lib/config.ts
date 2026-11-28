import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; siteUrl?: string };

/** API origin; override with EXPO_PUBLIC_API_URL when developing against a local API. */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? 'https://api.digimart360.in';
export const SITE_URL =
  process.env.EXPO_PUBLIC_SITE_URL ?? extra.siteUrl ?? 'https://digimart360.in';

export const colors = {
  surface: '#E8EEF1',
  shadowDark: '#C5D0D6',
  brand: '#009A5E',
  navy: '#003C48',
  teal: '#0C6078',
  accent: '#EB6A0A',
  muted: '#5B7480',
  danger: '#D64545',
  white: '#FFFFFF',
} as const;
