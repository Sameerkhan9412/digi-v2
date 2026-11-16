# ADR-0024: Production deploy from release tags, with one approval

- **Status:** Accepted
- **Date:** 2026-11-16
- **Hat:** DevOps engineer + System architect

## Context

ADR-0013 built staging: every merge to `develop` is tested, built, pushed to GHCR and deployed over SSH to one VPS. The brief asks for production to deploy from a **tagged release on `main`, after manual approval**, with the previous release kept ready for a one-command rollback.

## Decision

- **Trigger:** pushing a tag `vMAJOR.MINOR.PATCH` (optionally `-rc.1`). The workflow refuses a tag whose commit is not on `main`.
- **Gate order:** tag check → full CI on that commit → build images tagged with the release → **approval** → deploy → smoke tests.
- **One approval, two environments.** GitHub asks for approval on every job that uses a protected environment. Only the `deploy` job uses `production` (required reviewers, all secrets, the SSH key). The image builds use `production-build` (no reviewers), which holds only the public build-time values the web image bakes in (domains, browser Sentry DSN).
- **Images are built per release, not promoted from staging.** `develop` and `main` commits differ (merge commits), and the web image bakes in environment URLs (ADR-0005), so a staging image could never be reused. API, worker and backup images are still built once per release and deployed unchanged.
- **Same mechanics as staging, separate files.** `infra/docker-compose.production.yml`, `infra/production/{Caddyfile,render-env.sh,bin/*}` are derived from the staging files rather than switched by flags, so production cannot pick up a staging behaviour by accident. Differences:
  - no Mailpit; `SMTP_URL` and `MAIL_FROM` are required;
  - no seed: `deploy.sh` has no `--seed` option and the seed script refuses `APP_ENV=production` anyway;
  - Razorpay **live** keys are required (the API also checks this), invoices use the default `DM`/`CN` prefixes;
  - no `noindex` header, and the smoke test fails the release if one appears;
  - restore asks for the words `restore production`.
- **Rollback:** `bin/deploy.sh --rollback` on the server (fast, images are still there), or run the workflow by hand with `image_tag` set to an older release tag (it still needs approval). Migrations are not reverted; they must stay backward compatible with the previous release (ADR-0005).
- **Not configured yet = skipped, not failed.** A `configure` job skips the build and deploy until `WEB_DOMAIN`, `API_DOMAIN` and `SSH_HOST` exist on `production-build`, like staging (ADR-0013 follow-up).

## Consequences

- A release is `git tag vX.Y.Z && git push origin vX.Y.Z`, then one click to approve.
- The two environments must carry the same `WEB_DOMAIN` and `API_DOMAIN`; the smoke test catches a mismatch because the browser calls the API address baked into the image.
- The infra files exist twice. A fix to a shared part (for example the Caddy security headers) must be made in both; the runbook lists this.
- A rollback uses the infra files of the tag being rolled back to, so it only works for tags created after this ADR.
- Terraform and a managed database are not part of this decision. Hosting stays one VPS until traffic says otherwise.

## Alternatives considered

- **Promote the staging image.** Rejected: different commits and baked-in URLs (above).
- **One environment, two approval prompts.** Rejected: approving the image build and then the deploy is confusing and slow.
- **Flags inside the staging files** (`APP_ENV`-switched compose). Rejected: one wrong default would put demo data or a mail catcher on production.
