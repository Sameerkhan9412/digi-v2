# Runbook: production release, rollback and restore

Production runs on its **own Ubuntu VPS** with Docker Compose and Caddy, exactly like staging ([deploy.md](deploy.md), [ADR-0013](../adr/0013-staging-on-a-vps.md)), but it deploys from a **release tag on `main`** and **waits for a human to approve** ([ADR-0024](../adr/0024-production-deploy.md)). The workflow is [`.github/workflows/deploy-production.yml`](../../.github/workflows/deploy-production.yml).

Never share a server, database, secret, OAuth client or Cloudinary account between staging and production.

## What is different from staging

| Staging                                                                              | Production                                                              |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Every merge to `develop`                                                             | A tag `vX.Y.Z` on a commit that is on `main`, then an approval          |
| Mailpit catches all email                                                            | A real SMTP service (`SMTP_URL` and `MAIL_FROM` are required)           |
| Demo data (`--seed` on first deploy)                                                 | **No seed, ever.** The first admin is created by a command (below)      |
| Razorpay test keys                                                                   | Razorpay **live** keys (`rzp_live_...`); the API refuses anything else  |
| `noindex` header                                                                     | None; the smoke test fails the release if one appears                   |
| Images tagged with the commit SHA                                                    | Images tagged with the release (`v1.0.0`), `digimart360-web-production` |
| Environment `staging`                                                                | Environments `production-build` and `production`                        |
| Files `infra/docker-compose.staging.yml`, `infra/staging/*`, `infra/caddy/Caddyfile` | `infra/docker-compose.production.yml`, `infra/production/*`             |

A fix to something both share (for example the Caddy security headers) has to be made in both sets of files.

## 1. One-time setup

Do these in order. Steps marked "as staging" are the same as in [deploy.md](deploy.md); use the production server and production values.

1. **Server.** Create a separate VPS (2 vCPU, 4 GB RAM, 50 GB SSD or more; 8 GB is comfortable). Run `infra/staging/bootstrap-server.sh` on it as in deploy.md Steps 1, 3, 4 and 5 (the script is not staging-specific). Use a **new** deploy key pair for production.
2. **DNS.** Production web and API host names (for example `www.example.com` and `api.example.com`) as A records to the server. Seller websites: a wildcard `*.<sites root>` record and, when you have many sellers, a wildcard certificate (see the Caddyfile note and deploy.md section 5a).
3. **Secrets.** Generate fresh ones (deploy.md Step 6). Never reuse a staging secret. The password and key rules are checked by `infra/production/render-env.sh`.
4. **Third parties, production editions:**
   - Google OAuth: a production web client ID (authorised origin = the production web address).
   - Cloudinary: its own folder or account; the API writes to `digimart360/production`.
   - SMTP: a transactional email service (Brevo, Amazon SES, Resend, ...). Verify the sending domain (SPF, DKIM) first, or sign-in codes land in spam. Many VPS hosts block outbound port 25, so use the service's submission port (587 or 465).
   - Razorpay: switch the account to live, create the **live** webhook to `https://<api domain>/api/v1/payments/webhooks/razorpay`, and keep its secret.
   - Sentry: separate projects (or at least a separate environment) for api, worker and web.
   - Backups: an S3-compatible bucket and a heartbeat URL (deploy.md Step 12). Production without off-site backups is not ready.
5. **GitHub environments** (Settings → Environments):

   **`production-build`**: no reviewers. Public build settings for the web image.

   | Kind     | Name                                  | Value                                 |
   | -------- | ------------------------------------- | ------------------------------------- |
   | Variable | `WEB_DOMAIN`, `API_DOMAIN`            | bare host names, no `https://`        |
   | Variable | `SSH_HOST`                            | the server's IP (turns the deploy on) |
   | Variable | `SENTRY_ORG`, `SENTRY_PROJECT_WEB`    | optional                              |
   | Secret   | `SENTRY_DSN_WEB`, `SENTRY_AUTH_TOKEN` | optional                              |

   **`production`**: add yourself (and a second person if you have one) under **Required reviewers**, and limit **Deployment branches and tags** to tags matching `v*`. It carries everything else:

   | Kind     | Names                                                                                                                                                                                                                                                                                                                                |
   | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | Variable | `WEB_DOMAIN`, `API_DOMAIN` (**the same values as above**), `SSH_HOST`, `SSH_USER` (default `deploy`), `ACME_EMAIL`, `MAIL_FROM`, `GOOGLE_CLIENT_IDS`, `GOOGLE_WEB_CLIENT_ID`, `CLOUDINARY_CLOUD_NAME`, `RAZORPAY_KEY_ID`, `INVOICE_*`, `SITES_ROOT_DOMAIN`, `SITES_CNAME_TARGET`, `SITES_SERVER_IP`, `BACKUP_*`, `LOG_LEVEL`         |
   | Secret   | `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_ACCESS_SECRET`, `OTP_HMAC_SECRET`, `SMTP_URL`, `MEILI_MASTER_KEY`, `MEILI_SEARCH_KEY`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SENTRY_DSN_BACKEND`, `SENTRY_DSN_WEB`, `BACKUP_*` secrets |

   The full list and meaning of each name is in deploy.md Step 8; production has no `MAILPIT_*`.

6. **Protect `main`** (deploy.md Step 14) and consider protecting `v*` tags so only maintainers can create them.

Until `WEB_DOMAIN`, `API_DOMAIN` and `SSH_HOST` are set on `production-build`, pushing a tag runs the tag check and CI only, and shows a warning. Nothing is built or deployed.

## 2. Releasing

1. Merge what you want to ship from `develop` to `main` (a pull request).
2. Tag it and push the tag:

   ```bash
   git switch main && git pull
   git tag v1.0.0 && git push origin v1.0.0
   ```

3. Open **Actions → Deploy production**. The run checks the tag, runs CI and builds the images.
4. When it reaches **Deploy to production** it waits. Open the run, click **Review deployments**, tick `production`, and approve. Check first that the CI and image jobs are green and that this is the tag you meant.
5. The deploy job renders `.env`, copies the configuration, takes a **safety backup**, runs migrations, starts the release, waits for health checks and then runs the smoke tests. If the new release is not healthy, `deploy.sh` puts the previous one back and the job fails.

Plan migrations to be backward compatible with the previous release (ADR-0005): they are never reverted on a rollback.

### The very first release: create the admin

The database starts empty (no seed). After the first successful deploy:

```bash
ssh deploy@<server> 'cd /opt/digimart && bin/dc run --rm migrate node dist/cli/create-admin.js --email you@yourcompany.com'
```

Then sign in with that email at the production web address (the code arrives by email) and add categories, plans, banners and CMS pages in `/admin`. Production has no demo categories or plans; a store with no categories is empty. If you want the demo catalogue's categories as a starting point, create them in the admin panel; never run the seed script against production (it refuses to).

## 3. Rolling back

- **Fast, on the server** (the previous images are still there):

  ```bash
  ssh deploy@<server> 'bash /opt/digimart/bin/deploy.sh --rollback'
  ```

- **From GitHub:** Actions → Deploy production → **Run workflow** with `image_tag` = an older release tag (for example `v1.0.0`). It uses that tag's configuration and images and also waits for approval. It only works for tags created after this runbook, because older ones have no production files.

Either way the database keeps any migrations the bad release applied. If a migration must be undone, restore from backup (section 4) or write a corrective migration and release it as a new tag.

## 4. Restoring the database

Same as deploy.md section 4, using the production server and the production script:

```bash
ssh deploy@<server>
cd /opt/digimart
bin/restore.sh                               # lists backups, newest first
bin/restore.sh digimart-production-20261201T213000Z.dump
```

It asks you to type `restore production`. A **safety backup** is taken first. A restore drill every quarter belongs in deploy.md's drill log, with production marked.

## 5. Launch checklist

- [ ] DNS for web, API and the wildcard resolves to the production server; HTTPS works on all three.
- [ ] `https://<api>/ready` returns `ok` with the database and Redis up; `https://<web>/` renders.
- [ ] `curl -sI https://<web>/ | grep -i x-robots-tag` prints nothing (no `noindex`). `/robots.txt` and `/sitemap.xml` use the production address.
- [ ] A sign-in code arrives by email within a minute and is not in spam (check SPF and DKIM).
- [ ] A test payment with a real card for the smallest plan succeeds, the webhook marks it paid and the GST invoice PDF is correct. Refund it afterwards.
- [ ] The first admin can sign in and `/admin` works; categories, plans and credit packs exist.
- [ ] Live chat: the browser's network tab shows a websocket to `/api/v1/socket/` with status 101.
- [ ] A backup ran, appears in the off-site bucket, and the heartbeat monitor is green. A restore drill on a copy was done.
- [ ] Sentry receives a test error from the API, worker and web; uptime checks watch `/health` and `/ready`.
- [ ] `main` and `v*` tags are protected; the `production` environment has reviewers.

## 6. Not covered here

- Zero-downtime deploys: containers restart one after another; expect a short blip on each release. A second server behind a load balancer is the next step.
- Managed PostgreSQL or Redis, Terraform, a CDN or WAF (Cloudflare) in front, and autoscaling. The compose files are the starting point described in ADR-0013 and ADR-0024.
- Meilisearch runs on the same server when `MEILI_MASTER_KEY` is set (ADR-0020); size the server for it (add about 1 GB of RAM).
