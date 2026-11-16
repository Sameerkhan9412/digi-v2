# Bundled fonts

Self-hosted so `next build` never has to download fonts (a failed download broke CI image builds at random).

| File                                  | Family               | Subset     | Weights        | Licence |
| ------------------------------------- | -------------------- | ---------- | -------------- | ------- |
| `Inter-latin.woff2`                   | Inter                | latin      | 100–900 (var.) | SIL OFL |
| `Poppins-{500,600,700}-latin.woff2`   | Poppins              | latin      | 500, 600, 700  | SIL OFL |
| `NotoSansDevanagari-devanagari.woff2` | Noto Sans Devanagari | devanagari | 100–900 (var.) | SIL OFL |

They are the `woff2` files Google Fonts serves for those subsets. Latin-extended, Vietnamese, Cyrillic and Greek are not included: the site is English and Hindi. To add a subset, download its `woff2` from Google Fonts and register it in `src/app/layout.tsx`.
