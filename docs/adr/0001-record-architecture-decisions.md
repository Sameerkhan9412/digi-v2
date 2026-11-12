# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-11-08
- **Hat:** System architect

## Context

Digimart 360 will be built in phases over months, with a web team now and an Android team later. Decisions such as "why tokens instead of sessions" or "why Prisma 6" need to stay discoverable after the people who made them move on.

## Decision

Keep lightweight ADRs in `docs/adr/`, numbered `NNNN-kebab-title.md`, each with **Context**, **Decision** and **Consequences**, and the role ("hat") the decision came from. Every major choice (new service, new dependency outside the tech stack, data-model shape, hosting provider, security model) gets one in the same pull request as the change.

## Consequences

- Reviewers can reject a PR that makes a major choice without an ADR.
- Superseded ADRs stay in place with a link to the replacement, so the history is preserved.
