# ADR-0006: Design tokens and WCAG contrast adjustments

- **Status:** Accepted
- **Date:** 2026-11-08
- **Hat:** UI/UX designer

## Context

The brief's palette is sampled from the logo and must meet WCAG AA (4.5:1 for body text). Measured against the `surface` colour `#E8EEF1`, several tokens fail:

| Pair                             | Ratio | AA text                                      |
| -------------------------------- | ----- | -------------------------------------------- |
| `muted` #5B7480 on surface       | 4.2   | fails                                        |
| `brand` #009A5E text on surface  | 3.1   | fails (passes 3:1 for icons and focus rings) |
| white on `brand` #009A5E button  | 3.6   | fails                                        |
| white on `accent` #EB6A0A button | 3.2   | fails                                        |
| `danger` #D64545 text on surface | 3.7   | fails                                        |

## Decision

Keep the logo colours for decoration, icons, focus rings and large display text, and add AA-safe **strong** variants for text and for solid buttons with white labels:

| Token           | Value                 | Use                                            | Ratio                           |
| --------------- | --------------------- | ---------------------------------------------- | ------------------------------- |
| `brand-strong`  | #007A4B               | links, green text, primary button fill         | 4.6 on surface, 5.4 under white |
| `accent-strong` | #BF4E00               | CTA buttons (Post Requirement, Get Best Price) | 4.9 under white                 |
| `danger-strong` | #B42318               | error text, destructive buttons                | 5.6 on surface                  |
| `muted`         | #526B76 (was #5B7480) | captions, placeholders                         | 4.8 on surface                  |
| `warning`       | #E9A23B               | badge fill, always with navy text              | 5.6                             |
| `edge` (1a)     | #73878F               | 1px border of inputs, checkboxes, switches     | 3.2 on surface (WCAG 1.4.11)    |

**Phase 1a addition: `edge`.** The brief asks for a "subtle 1px border" on inputs. Drawn in `shadow-dark` (#C5D0D6), that border is only about 1.3:1 against the surface, so a control's boundary would fail WCAG 1.4.11 (non-text contrast, 3:1). `edge` is the lightest tone that passes. Dividers and table rules, which carry no meaning on their own, stay in `shadow-dark`.

Tokens live in `packages/ui/src/tokens.ts` (the source of truth). They are mirrored in `theme.css` (Tailwind v4 `@theme`) and emitted as `dist/tokens.json` for Android and the site templates. `tokens.test.ts` fails the build if `theme.css` drifts from the tokens **or** if any text/background pair drops below AA. `contrast.ts` is exported so the Phase 4 theme editor can reject seller colour overrides that fail AA.

## Consequences

- Primary and accent buttons look slightly deeper than the logo colours. The logo itself is untouched.
- Designers pick the `-strong` token whenever colour carries text, and the tests enforce this for the core pairs.
