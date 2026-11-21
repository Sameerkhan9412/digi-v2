/**
 * Digimart 360 design tokens — the single source of truth.
 *
 * - `src/styles/theme.css` mirrors these values for Tailwind v4 (a test keeps them in sync).
 * - `dist/tokens.json` is emitted at build time for the Android app (Jetpack Compose) and
 *   the white-label site templates.
 *
 * Logo colours (`brand`, `accent`, `danger`) fail WCAG AA as text on the surface or under
 * white labels, so each has a `*Strong` variant for text and solid fills. See ADR-0006.
 */
export const colors = {
  surface: '#E8EEF1',
  shadowDark: '#C5D0D6',
  shadowLight: '#FFFFFF',

  /** Logo green: icons, borders, focus rings, large display text (3:1 on surface). */
  brand: '#009A5E',
  /** AA-safe green: links, body-size green text, solid primary buttons with white labels. */
  brandStrong: '#007A4B',
  navy: '#003C48',
  teal: '#0C6078',
  /** Logo orange: decorative highlights and large text only. */
  accent: '#EB6A0A',
  /** AA-safe orange: solid CTA buttons (Post Requirement, Get Best Price) with white labels. */
  accentStrong: '#B34700',
  /** Captions and placeholders. Darkened from the brief's #5B7480 (4.2:1) to pass AA. */
  muted: '#526B76',
  /** Borders of inputs, checkboxes and switches: 3.2:1 on surface (WCAG 1.4.11 non-text contrast). */
  edge: '#73878F',

  danger: '#D64545',
  dangerStrong: '#B42318',
  success: '#009A5E',
  successStrong: '#007A4B',
  /** Warning is a fill colour: always pair it with navy text. */
  warning: '#E9A23B',
  white: '#FFFFFF',
} as const;

export const darkColors = {
  surface: '#1E2A30',
  shadowDark: '#141D21',
  shadowLight: '#28373F',
} as const;

export const shadows = {
  neuRaised: '8px 8px 16px var(--shadow-dark), -8px -8px 16px var(--shadow-light)',
  neuRaisedSm: '4px 4px 8px var(--shadow-dark), -4px -4px 8px var(--shadow-light)',
  neuInset: 'inset 4px 4px 8px var(--shadow-dark), inset -4px -4px 8px var(--shadow-light)',
  neuFlat: 'none',
} as const;

export const radii = {
  card: '16px',
  control: '12px',
  pill: '9999px',
} as const;

export const typography = {
  headingFamily: 'Poppins',
  bodyFamily: 'Inter',
  bodySize: '15px',
  lineHeight: 1.5,
} as const;

export const spacing = { gridUnit: 4 } as const;

export const motion = {
  durationFast: '150ms',
  durationBase: '200ms',
  easing: 'cubic-bezier(0, 0, 0.2, 1)',
} as const;

export const tokens = {
  colors,
  darkColors,
  shadows,
  radii,
  typography,
  spacing,
  motion,
} as const;

export type ColorToken = keyof typeof colors;

/** Kebab-case CSS variable name for a colour token: brandStrong → --color-brand-strong. */
export function cssVarName(token: ColorToken): string {
  return `--color-${token.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}`;
}
