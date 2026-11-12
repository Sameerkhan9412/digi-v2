## What

<!-- One or two sentences. Link the issue / phase. -->

## Why

## How to test

## Checklist

- [ ] Conventional commit title (`feat(api): ...`, `fix(web): ...`)
- [ ] New/changed endpoints are in the OpenAPI spec (`pnpm openapi:generate` committed)
- [ ] Mutations check ownership and role in the API
- [ ] List endpoints are paginated and select only returned fields
- [ ] UI works at 360px / 768px / 1280px, keyboard-usable, AA contrast
- [ ] New env vars added to the Zod schema and `.env.example`
- [ ] ADR added for any major decision
