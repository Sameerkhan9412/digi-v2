import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, meetsAA } from './contrast';
import { colors, cssVarName, type ColorToken } from './tokens';

const themeCss = readFileSync(new URL('./styles/theme.css', import.meta.url), 'utf8');

describe('theme.css', () => {
  it.each(Object.entries(colors) as [ColorToken, string][])(
    'defines %s with the same value as tokens.ts',
    (token, value) => {
      const pattern = new RegExp(`${cssVarName(token)}:\\s*(#[0-9A-Fa-f]{6});`);
      const match = pattern.exec(themeCss);
      expect(match, `${cssVarName(token)} missing from theme.css`).not.toBeNull();
      expect(match?.[1]?.toUpperCase()).toBe(value.toUpperCase());
    },
  );
});

describe('WCAG AA guard-rails (ADR-0006)', () => {
  const s = colors.surface;

  it.each([
    ['navy body text', colors.navy, s],
    ['teal secondary text', colors.teal, s],
    ['muted captions', colors.muted, s],
    ['brand-strong links', colors.brandStrong, s],
    ['danger-strong error text', colors.dangerStrong, s],
    ['accent-strong text on the Sell outline button', colors.accentStrong, s],
    ['white on primary button', colors.white, colors.brandStrong],
    ['white on accent CTA button', colors.white, colors.accentStrong],
    ['white on danger button', colors.white, colors.dangerStrong],
    ['navy on warning badge', colors.navy, colors.warning],
  ])('%s passes 4.5:1', (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['brand focus ring / icons', colors.brand],
    ['teal icons', colors.teal],
    ['edge borders on inputs and switches', colors.edge],
  ])('%s passes 3:1 against the surface (non-text UI)', (_label, fg) => {
    expect(meetsAA(fg, s, 'ui')).toBe(true);
  });

  it('documents why the raw logo colours are not used for body text', () => {
    expect(meetsAA(colors.brand, s)).toBe(false);
    expect(meetsAA(colors.white, colors.accent)).toBe(false);
    expect(meetsAA('#5B7480', s)).toBe(false); // the brief's original muted value
  });
});

describe('plan badge contrast (ADR-0015)', () => {
  it('meets WCAG AA for Silver, Gold and Platinum badge text', async () => {
    const { contrastRatio, meetsAA } = await import('./contrast');
    expect(meetsAA('#003C48', '#E8EEF1')).toBe(true); // silver: navy on surface
    expect(meetsAA('#003C48', '#E9A23B')).toBe(true); // gold: navy on warning
    expect(meetsAA('#FFFFFF', '#003C48')).toBe(true); // platinum: white on navy
    expect(contrastRatio('#003C48', '#E9A23B')).toBeGreaterThan(4.5);
  });
});
