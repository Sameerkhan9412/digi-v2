# Runbook: staging deploy, rollback and restore

Staging runs on **one Ubuntu VPS** with Docker Compose. Caddy terminates HTTPS with automatic Let's Encrypt certificates. Every merge to `develop` is tested, built, pushed to GitHub Container Registry (GHCR) and deployed by [`.github/workflows/deploy-staging.yml`](../../.github/workflows/deploy-staging.yml). Design: [ADR-0013](../adr/0013-staging-on-a-vps.md).

Throughout, replace:

| Placeholder                  | Example                                        |
| ---------------------------- | ---------------------------------------------- |
| `staging.yourdomain.com`     | the web address (GitHub variable `WEB_DOMAIN`) |
| `api.staging.yourdomain.com` | the API address (`API_DOMAIN`)                 |
| `<server-ip>`                | the VPS's public IPv4 address                  |
| `<owner>/<repo>`             | your GitHub repository                         |

```
                        ┌──────────────── VPS: /opt/digimart ────────────────┐
 browser / Android ──►  │ caddy :443 ─┬─► web:3000 ──► api:4000 ─► postgres  │
                        │             ├─► api:4000            └──► redis     │
                        │             └─► /_mail/ ► mailpit   worker ─► both  │
                        │ backup (daily pg_dump ► ./backups ► optional S3)    │
                        └─────────────────────────────────────────────────────┘
```

| Path on the server                                                     | What                                                                    |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/opt/digimart/docker-compose.staging.yml`, `caddy/Caddyfile`, `bin/*` | Copied from the repo on every deploy (do not edit them on the server)   |
| `/opt/digimart/.env`                                                   | Secrets, rendered from GitHub on every deploy (mode 600)                |
| `/opt/digimart/release.env`                                            | `IMAGE_TAG` (running release) and `PREVIOUS_TAG` (rollback target)      |
| `/opt/digimart/backups/`                                               | Daily database backups, 30 days (root-only)                             |
| `bin/dc`                                                               | `docker compose` with the right files loaded. Use it for every command. |

> **Production?** It has its own runbook: [production-deploy.md](production-deploy.md).

> **Not configured yet?** Until `WEB_DOMAIN`, `API_DOMAIN` and `SSH_HOST` are set as variables on the GitHub `staging` environment, a merge to `develop` runs CI only. The image, deploy and smoke-test jobs are skipped (the run shows a notice, not a failure). Nothing else changes once you add them.

---

## 1. First-time setup

Do these once, in order. Steps 1–8 take about an hour.

### Step 1: Create the server

- **Provider:** any VPS host with a Mumbai or Bangalore region, for example DigitalOcean BLR1, AWS Lightsail ap-south-1, Hetzner or Vultr.
- **Image:** Ubuntu 24.04 LTS, x86_64.
- **Size:** at least 2 vCPU, 4 GB RAM and 50 GB SSD. PostgreSQL, Redis, three Node apps and Caddy fit comfortably.
- **Access:** add **your own SSH public key** when you create the server. Don't use a password login.
- **Backups:** turn on the provider's weekly snapshot if offered. It's a cheap extra safety net.

Write down the public IPv4 address (`<server-ip>`).

### Step 2: Point the domains at it

At your DNS provider, create two **A records**:

| Name                         | Type | Value         | TTL |
| ---------------------------- | ---- | ------------- | --- |
| `staging.yourdomain.com`     | A    | `<server-ip>` | 300 |
| `api.staging.yourdomain.com` | A    | `<server-ip>` | 300 |

On Cloudflare, set both to **DNS only (grey cloud)**. Caddy then gets the certificates itself and sees real client IPs. (If you later turn on the orange-cloud proxy, set the GitHub variable `TRUST_PROXY_HOPS` to `2`.)

Check from your computer (both must print `<server-ip>`):

```bash
dig +short staging.yourdomain.com
dig +short api.staging.yourdomain.com
```

### Step 3: Create the deploy key and prepare the server

1. On **your computer**, make a key that only GitHub Actions will use:

   ```bash
   ssh-keygen -t ed25519 -N "" -C "github-actions-staging" -f ./digimart-staging-deploy
   # creates digimart-staging-deploy (private: goes into GitHub) and .pub (public: goes on the server)
   ```

2. Copy the bootstrap script to the server and run it as root. It installs Docker, creates the `deploy` user (with your key and the CI key), turns on the firewall, automatic security updates and 2 GB swap, and creates `/opt/digimart`:

   ```bash
   scp infra/staging/bootstrap-server.sh root@<server-ip>:/root/
   ssh root@<server-ip> "bash /root/bootstrap-server.sh '$(cat digimart-staging-deploy.pub)'"
   ```

   (If your provider gives you an `ubuntu` user instead of `root`, use `ubuntu@` and `sudo bash`.)

3. Check that the deploy user works **from a new terminal**:

   ```bash
   ssh deploy@<server-ip> docker ps     # prints an empty table, no errors
   ```

### Step 4: Lock down SSH

Only do this after step 3.3 works. Keep your current root session open while testing, so a mistake can't lock you out.

```bash
ssh root@<server-ip>
cat > /etc/ssh/sshd_config.d/99-digimart.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
CONF
sshd -t && systemctl reload ssh
```

From another terminal, `ssh deploy@<server-ip>` must still work and `ssh root@<server-ip>` must be refused. From now on, log in as `deploy`, which has `sudo` only if you add it. You can, but you don't need to.

### Step 5: Record the server's host key

GitHub Actions only connects to a server whose host key it already knows, which protects against an impostor answering on that IP.

```bash
ssh-keyscan -t ed25519 <server-ip> 2>/dev/null > staging-known-hosts
cat staging-known-hosts      # one line: "<server-ip> ssh-ed25519 AAAA…"
```

Compare it with the key the server itself reports (from your provider's web console, or the SSH session):

```bash
ssh deploy@<server-ip> "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub"
ssh-keygen -lf staging-known-hosts       # the SHA256 fingerprints must match
```

### Step 6: Generate the secrets

On your computer (each command prints one value; keep them in your password manager):

```bash
openssl rand -hex 32   # POSTGRES_PASSWORD
openssl rand -hex 32   # REDIS_PASSWORD
openssl rand -hex 48   # JWT_ACCESS_SECRET
openssl rand -hex 48   # OTP_HMAC_SECRET   (must differ from the JWT secret)
```

Pick a password for the staging mail viewer (QA uses it to read sign-in codes) and hash it on the server:

```bash
ssh deploy@<server-ip> "docker run --rm caddy:2.10-alpine caddy hash-password --plaintext 'choose-a-long-password'"
# prints $2a$14$…  → MAILPIT_PASSWORD_HASH
```

### Step 7: Error tracking (Sentry)

1. Sign up at sentry.io (the free plan is enough for staging) and create an organisation.
2. Create two projects:
   - **`digimart-backend`**, platform _Node.js_, for the API and worker. Events are tagged `service: api` or `service: worker`.
   - **`digimart-web`**, platform _Next.js_.
3. Copy each project's **DSN** (Settings → Projects → Client Keys).
4. Optional, for readable browser stack traces: go to Settings → Auth Tokens → _Create Organization Token_. That token is `SENTRY_AUTH_TOKEN`, and your organisation slug is `SENTRY_ORG`.

The apps only send errors and a sample of performance traces. They never send cookies, request bodies, query strings, IP addresses or auth headers (ADR-0013).

### Step 8: Add the secrets and variables in GitHub

1. Go to the repository → **Settings → Environments → New environment**, and name it `staging`.
2. Under **Deployment branches and tags**, choose _Selected branches and tags_ and add `develop`.
3. Add these **environment secrets** (Settings → Environments → staging → _Add environment secret_):

| Secret                        | Required    | Value                                                                                                                          |
| ----------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `SSH_PRIVATE_KEY`             | yes         | Full contents of `digimart-staging-deploy` (the private key file)                                                              |
| `SSH_KNOWN_HOSTS`             | yes         | Contents of `staging-known-hosts` (step 5)                                                                                     |
| `POSTGRES_PASSWORD`           | yes         | Step 6                                                                                                                         |
| `REDIS_PASSWORD`              | yes         | Step 6                                                                                                                         |
| `JWT_ACCESS_SECRET`           | yes         | Step 6                                                                                                                         |
| `OTP_HMAC_SECRET`             | yes         | Step 6                                                                                                                         |
| `MAILPIT_PASSWORD_HASH`       | yes         | Step 6 (the `$2a$…` hash, not the password)                                                                                    |
| `SENTRY_DSN_BACKEND`          | recommended | DSN of `digimart-backend`                                                                                                      |
| `SENTRY_DSN_WEB`              | recommended | DSN of `digimart-web`                                                                                                          |
| `SENTRY_AUTH_TOKEN`           | optional    | Uploads browser source maps                                                                                                    |
| `CLOUDINARY_API_KEY`          | for uploads | Cloudinary → Settings → API Keys                                                                                               |
| `CLOUDINARY_API_SECRET`       | for uploads | Same page                                                                                                                      |
| `SMTP_URL`                    | optional    | Real email, e.g. `smtps://user:pass@smtp.provider.com:465`. **Empty = all mail goes to the staging mail viewer** (recommended) |
| `BACKUP_S3_ACCESS_KEY_ID`     | optional    | Off-site backups (step 12)                                                                                                     |
| `BACKUP_S3_SECRET_ACCESS_KEY` | optional    | Off-site backups                                                                                                               |
| `BACKUP_HEARTBEAT_URL`        | optional    | Alerts when a backup is missed (step 12)                                                                                       |

4. Add these **environment variables** (same page → _Add environment variable_):

| Variable                                                                         | Required    | Value                                                                                                                                             |
| -------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SSH_HOST`                                                                       | yes         | `<server-ip>`                                                                                                                                     |
| `SSH_USER`                                                                       | no          | `deploy` (default)                                                                                                                                |
| `WEB_DOMAIN`                                                                     | yes         | `staging.yourdomain.com` (no `https://`)                                                                                                          |
| `API_DOMAIN`                                                                     | yes         | `api.staging.yourdomain.com`                                                                                                                      |
| `ACME_EMAIL`                                                                     | yes         | Your email for Let's Encrypt expiry notices                                                                                                       |
| `CLOUDINARY_CLOUD_NAME`                                                          | for uploads | Your Cloudinary cloud name (uploads go to `digimart360/staging`)                                                                                  |
| `GOOGLE_CLIENT_IDS`                                                              | optional    | Google OAuth client ids (web, Android), comma-separated. Add `https://staging.yourdomain.com` as an authorised JavaScript origin in Google Cloud. |
| `GOOGLE_WEB_CLIENT_ID`                                                           | optional    | The web client id (shows the Google button)                                                                                                       |
| `MAIL_FROM`                                                                      | optional    | `Digimart 360 Staging <no-reply@yourdomain.com>`                                                                                                  |
| `SENTRY_ORG`                                                                     | optional    | Sentry organisation slug (source maps)                                                                                                            |
| `SENTRY_PROJECT_WEB`                                                             | optional    | `digimart-web` (source maps)                                                                                                                      |
| `MAILPIT_USER`                                                                   | optional    | Mail viewer user name (default `qa`)                                                                                                              |
| `LOG_LEVEL`                                                                      | optional    | `info` (default) or `debug`                                                                                                                       |
| `TRUST_PROXY_HOPS`                                                               | optional    | `1` (default); `2` behind Cloudflare's proxy                                                                                                      |
| `BACKUP_TIME`                                                                    | optional    | Daily backup time in UTC, default `21:30` (03:00 IST)                                                                                             |
| `BACKUP_RETENTION_DAYS`                                                          | optional    | Days to keep local backups (default `30`)                                                                                                         |
| `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_PREFIX` | optional    | Off-site backups (step 12)                                                                                                                        |

The workflow validates all of these before touching the server. A missing or malformed value fails the run with a message naming it. Delete the local key files once they're stored in GitHub and your password manager:

```bash
rm digimart-staging-deploy digimart-staging-deploy.pub staging-known-hosts
```

### Step 8b: Payments (Razorpay, Phase 3)

Staging uses Razorpay **test mode** only; the deploy refuses live keys.

1. In the Razorpay dashboard (test mode), go to **Account & Settings → API Keys** and generate a key pair.
2. Go to **Webhooks → Add new webhook**:
   - **URL:** `https://api.staging.yourdomain.com/api/v1/payments/webhooks/razorpay`
   - **Secret:** a new random value (`openssl rand -hex 32`)
   - **Events:** `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`
3. Add to the GitHub `staging` environment:

| Name                      | Type     | Value                                                    |
| ------------------------- | -------- | -------------------------------------------------------- |
| `RAZORPAY_KEY_ID`         | variable | `rzp_test_…`                                             |
| `RAZORPAY_KEY_SECRET`     | secret   | The key secret                                           |
| `RAZORPAY_WEBHOOK_SECRET` | secret   | The webhook secret from step 2                           |
| `INVOICE_LEGAL_NAME`      | variable | Your registered company name                             |
| `INVOICE_GSTIN`           | variable | Your GSTIN (decides CGST+SGST vs IGST)                   |
| `INVOICE_ADDRESS`         | variable | Registered office address                                |
| `INVOICE_EMAIL`           | variable | Billing contact email (optional)                         |
| `INVOICE_SAC`             | variable | SAC code confirmed by your accountant (default `998365`) |

Staging invoices are numbered `STG/…` so they can never be mistaken for real ones. To check, buy a credit pack on `https://staging.yourdomain.com/pricing` with Razorpay's test UPI id `success@razorpay`. Then confirm under **Admin → Payments** that the webhook event shows as _Processed_, and look in `/_mail/` for the invoice email.

### Step 9: First deploy (with demo data)

1. Make sure the `develop` branch exists on GitHub and contains this commit.
2. Go to **Actions → Deploy staging → Run workflow**. Choose branch `develop`, leave _image_tag_ empty and tick **seed**.
3. Watch the run. It goes CI (about 10 min), then images (about 5–10 min the first time, faster later thanks to caching), then deploy (about 2 min), then smoke tests. Caddy gets the certificates during the first request, so the smoke tests retry for about a minute.
4. If the "Check the images exist" or "Deploy" step fails with **denied** or **unauthorized** from ghcr.io: open your GitHub profile or org → **Packages**. For each `digimart360-*` package, go to _Package settings → Manage Actions access_ and add this repository with **Read**. Then re-run the job.

Later merges to `develop` deploy automatically, without seeding.

### Step 10: Sign in as an admin

The seed includes `admin@digimart360.example`. On staging, all email is caught by the mail viewer, so:

1. Open `https://staging.yourdomain.com/login` and enter `admin@digimart360.example`.
2. Open `https://staging.yourdomain.com/_mail/` and log in as `qa` with the step 6 password. Read the 6-digit code.
3. Open `https://staging.yourdomain.com/admin`.

To make your own address an admin as well (the email must be one you can read: the mail viewer, or a real inbox if `SMTP_URL` is set):

```bash
ssh deploy@<server-ip>
cd /opt/digimart
bin/dc --profile tools run --rm migrate node dist/cli/create-admin.js --email you@yourdomain.com --name "Your Name"
```

### Step 11: Check everything

| Check                          | How                                                                                                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                            | `https://staging.yourdomain.com` shows the seeded homepage with a padlock                                                                                                                                                                           |
| API                            | `https://api.staging.yourdomain.com/ready` → `"status":"ok"` with database and redis ok                                                                                                                                                             |
| Swagger (for the Android team) | `https://api.staging.yourdomain.com/api/docs`                                                                                                                                                                                                       |
| Not indexed                    | `curl -sI https://staging.yourdomain.com \| grep -i x-robots` → `noindex, nofollow`                                                                                                                                                                 |
| Containers                     | `bin/dc ps`: every service `running (healthy)` or `running`                                                                                                                                                                                         |
| Sentry                         | `bin/dc exec -T api node -e "const S=require('@sentry/nestjs');S.init({dsn:process.env.SENTRY_DSN,environment:'staging'});S.captureMessage('staging test');S.flush(5000).then(()=>console.log('sent'))"`, then check the `digimart-backend` project |
| Backups                        | `bin/dc exec backup backup.sh`, then `sudo ls -lh /opt/digimart/backups` (step 12)                                                                                                                                                                  |

### Step 12: Backups off the server, and alerts

Local backups die with the disk, so copy them off-site:

1. Create a bucket at any S3-compatible store, for example Cloudflare R2 (no egress fees), Backblaze B2 or AWS S3 (ap-south-1). Use a key that can only write to that bucket, and turn on the bucket's lifecycle rule to delete objects after 90 days.
2. Set `BACKUP_S3_BUCKET`, the key pair secrets and, for R2 or B2, `BACKUP_S3_ENDPOINT` (for example `https://<account-id>.r2.cloudflarestorage.com`, with `BACKUP_S3_REGION=auto`).
3. Missed-backup alert: create a check at healthchecks.io (free) with _period 1 day, grace 2 hours_. Set its ping URL as `BACKUP_HEARTBEAT_URL`. Failures ping `<url>/fail`, so you hear about them straight away.
4. Redeploy so the settings reach the server (section 3, "Apply changed secrets"). Then run `bin/dc exec backup backup.sh` once and check the bucket.

### Step 13: Uptime monitoring

In UptimeRobot or Better Stack (free tiers are fine), add HTTPS keyword monitors every 5 minutes, with alerts to your email or Slack:

- `https://api.staging.yourdomain.com/ready`: expect `"ok"` (database and Redis reachable)
- `https://staging.yourdomain.com/api/health`: expect `"ok"`

Sentry already alerts on new errors by default (email). Add a Slack integration if the team uses Slack.

### Step 14: Protect the branch

Repository → Settings → Branches → add a rule for `develop`: _Require a pull request_ and _Require status checks to pass_ (`Lint, typecheck, test, build, OpenAPI` and the Docker image checks from CI). Nothing reaches staging without passing tests.

---

## 2. Deploying

**Normal deploys need no action.** Merge a pull request into `develop`. The workflow:

1. runs the full CI suite;
2. builds and pushes `ghcr.io/<owner>/digimart360-{api,worker,backup,web-staging}:<commit-sha>`;
3. copies the compose file, Caddyfile and scripts, and renders `.env` from the GitHub secrets;
4. runs `bin/deploy.sh <sha>` on the server:
   - pull the images;
   - start the databases;
   - validate the Caddyfile;
   - take a **safety backup**;
   - run `prisma migrate deploy`;
   - start every service and **wait for the health checks**;
   - confirm the API reports the new version;
5. runs smoke tests against the public URLs.

If the new release doesn't become healthy, `deploy.sh` **puts the previous images back automatically** and the run fails. The database keeps the new migrations (see rollback below).

Useful commands on the server (`ssh deploy@<server-ip>`, then `cd /opt/digimart`):

```bash
bin/dc ps                                   # status and health
cat release.env                             # running and previous release
bin/dc logs -f --tail=200 api               # live logs (JSON lines; add --no-log-prefix to pipe into jq)
bin/dc logs --no-log-prefix --since=1h api | jq -c 'select(.level >= 50)'           # errors in the last hour
bin/dc logs --no-log-prefix api | jq -c 'select(.req.id == "<request id>")'         # one request, by id
bin/dc logs --no-log-prefix --since=10m caddy | jq -c '{status, uri: .request.uri, ms: (.duration*1000|floor)}'
bin/dc restart worker                       # restart one service (same release)
docker system df                            # disk used by images and volumes
```

Every API error response carries a `requestId`. The same id is on the log lines and on the Sentry event (tag `requestId`), so a screenshot from QA leads straight to the logs.

---

## 3. Rolling back

Pick the fastest option that fits:

| Situation                                     | Do this                                                                                                                                                                            |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The last deploy is bad (fastest, about 1 min) | `ssh deploy@<server-ip> 'cd /opt/digimart && bin/deploy.sh --rollback'`. It switches to `PREVIOUS_TAG`, whose images are still on the server.                                      |
| You need an older release                     | Actions → Deploy staging → Run workflow, with _image_tag_ = the full commit SHA of that release (from an earlier run's summary or the GHCR package page). No rebuild; about 3 min. |
| The fix is a code change                      | Revert the commit on `develop` (`git revert <sha>`, then open a PR). It deploys like any other merge.                                                                              |

**Migrations are not rolled back.** Every migration must work with both the new and the previous release (expand → migrate → contract, ADR-0005). If a migration itself destroyed data, restore the database (section 4) from the safety backup that `deploy.sh` took just before it. Its timestamp matches the deploy time.

### Apply changed secrets without a code change

After editing a secret or variable in GitHub, run **Actions → Deploy staging → Run workflow** with _image_tag_ = the SHA in `release.env` (the running release). The workflow re-renders `.env` and restarts the services.

Secret-specific notes:

- **`JWT_ACCESS_SECRET`:** every access token becomes invalid. Users are refreshed silently or, at worst, asked to sign in again.
- **`OTP_HMAC_SECRET`:** codes sent in the last 10 minutes stop working.
- **`POSTGRES_PASSWORD`:** the PostgreSQL user's password is only set when the database is first created, so change it in the database **first**, then in GitHub, then redeploy:

  ```bash
  bin/dc exec -T postgres psql -U digimart -d digimart -c "ALTER USER digimart PASSWORD '<new hex password>'"
  ```

- **`REDIS_PASSWORD`:** applied on redeploy; Redis restarts with it.

---

## 4. Restoring the database

Backups are written daily at `BACKUP_TIME` (UTC) and before every deploy, to `/opt/digimart/backups/digimart-staging-<UTC timestamp>.dump` (PostgreSQL custom format, checked with `pg_restore --list` before it is kept), and optionally copied off-site.

### From a backup on the server

```bash
ssh deploy@<server-ip>
cd /opt/digimart
bin/restore.sh                                            # lists backups, newest first
bin/restore.sh digimart-staging-20261111T213000Z.dump     # asks you to type "restore staging"
```

`restore.sh` takes a safety backup of the current database, stops the API, worker and web, drops and recreates the database, restores the file, applies any newer migrations, clears cached pages in Redis and starts the apps. Expect about a minute for staging-sized data.

### From the off-site bucket (server lost or disk failed)

1. If the server is gone, build a new one (steps 1–5, plus step 8's `SSH_HOST` and `SSH_KNOWN_HOSTS`) and run a normal deploy **without** seed, which creates an empty database.
2. Copy the backup down:

   ```bash
   cd /opt/digimart
   bin/dc run --rm --no-deps backup sh -c \
     'aws s3 cp ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT} \
        s3://$BACKUP_S3_BUCKET/${BACKUP_S3_PREFIX}/staging/digimart-staging-<timestamp>.dump /backups/'
   ```

3. Run `bin/restore.sh digimart-staging-<timestamp>.dump`.

### Restore drill (quarterly)

A backup that has never been restored is a hope, not a backup. Once a quarter:

1. Run `bin/dc exec backup backup.sh`.
2. Restore the newest file with `bin/restore.sh`.
3. Sign in, open a product and an enquiry, and check the admin dashboard counts.
4. Note the date and how long it took at the bottom of this file.

---

## 5a. Seller websites: DNS and certificates

Seller sites need no extra containers, only DNS (design: [ADR-0019](../adr/0019-custom-domains-and-tls.md)):

1. **Wildcard record.** Add `*.<SITES_ROOT_DOMAIN>` (an A record to the server's IPv4) so `acme.<root>` reaches Caddy. On staging the root defaults to the web domain, so this is `*.<web domain>`.
2. **CNAME target.** Add `sites.<SITES_ROOT_DOMAIN>` as an A record to the same IPv4. Sellers point their own domains here. Optionally set `SITES_SERVER_IP` in the environment so sellers with a bare domain are shown an A record.
3. **Nothing else.** Caddy asks the API (`/api/v1/sites/tls-allowed`) before requesting each certificate, so certificates appear on the first visit to a seller's address.

Checks:

- `docker compose logs caddy` shows certificate requests. A name the API refuses is logged as not allowed and no certificate is requested.
- A seller's domain stays "Waiting for DNS" after a day: confirm the TXT record with `dig TXT _digimart-verify.<domain>`, and that a Cloudflare record is set to "DNS only".
- Let's Encrypt allows 50 new certificates per registered domain per week. Move subdomains to a wildcard certificate (DNS challenge) if that is ever reached.

## 5b. Search (Meilisearch)

Staging searches PostgreSQL until Meilisearch is switched on (design: [ADR-0020](../adr/0020-meilisearch-search.md)).

1. **Turn it on.** Add a GitHub environment secret `MEILI_MASTER_KEY` (`openssl rand -hex 32`) and redeploy. The deploy starts the `meilisearch` container and points the API and worker at it.
2. **Fill the index.** The worker creates the indexes and fills them from the database within a few minutes of starting. To rebuild everything at any time: `/opt/digimart/bin/dc exec worker node dist/search/reindex.cli.js`, then watch `docker compose logs -f worker` for "Search index rebuilt".
3. **Optional: a search-only key for the API.** By default the API uses the master key. To limit it to searching, create a key and store it as the secret `MEILI_SEARCH_KEY`:
   `/opt/digimart/bin/dc exec meilisearch wget -qO- --header "Authorization: Bearer $MEILI_MASTER_KEY" --header "Content-Type: application/json" --post-data '{"description":"api search","actions":["search"],"indexes":["*"],"expiresAt":null}' http://localhost:7700/keys`
   Copy the `key` value from the answer.
4. **Switch it off.** Remove the `MEILI_MASTER_KEY` secret and redeploy. The API goes back to PostgreSQL; nothing else changes.

Checks: `curl http://localhost:7700/health` inside the container returns `available`; a search for a misspelt product name (for example "sarre") still finds sarees. If the API log shows "Meilisearch failed, using PostgreSQL", search keeps working from the database while you investigate.

Phase 5 verification (search, chat, bulk upload, languages, PWA): [staging-verification.md](staging-verification.md).

## 5. Troubleshooting

| Symptom                                            | Likely cause and fix                                                                                                                                                                                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser shows a certificate error on first deploy  | DNS not pointing at the server yet, or port 80/443 blocked. Check `dig`, then `bin/dc logs caddy`. Let's Encrypt limits failed attempts, so fix DNS before retrying.                                                                               |
| `502 Bad Gateway`                                  | A container is down or restarting: `bin/dc ps`, then `bin/dc logs --tail=100 api web`.                                                                                                                                                             |
| API exits with `Invalid environment configuration` | The log lists each bad variable. Fix it in GitHub, then redeploy (section 3).                                                                                                                                                                      |
| Deploy fails at "running migrations"               | The previous release is still running. Read the error in the workflow log, fix the migration, and merge again.                                                                                                                                     |
| No emails / no sign-in codes                       | With `SMTP_URL` empty they are in `/_mail/`. Otherwise check `bin/dc logs --no-log-prefix worker \| jq -c 'select(.msg \| test("mail";"i"))'`.                                                                                                     |
| Payment stuck on "Confirming…"                     | The webhook is not reaching the API. In Razorpay → Webhooks, check the delivery log for the URL and secret. The checkout still confirms through the API's fallback after about 10 s; also see **Admin → Payments** → the payment's webhook events. |
| `PAYMENTS_UNAVAILABLE` on /pricing                 | The `RAZORPAY_*` values are missing (step 8b).                                                                                                                                                                                                     |
| Uploads fail with `MEDIA_UNAVAILABLE`              | The Cloudinary variables are missing (step 8).                                                                                                                                                                                                     |
| Disk filling up                                    | `docker system df`. Old images are pruned on each deploy, and container logs rotate at 5 × 20 MB. Backups: lower `BACKUP_RETENTION_DAYS`.                                                                                                          |
| Server rebooted                                    | Nothing to do: every service has `restart: unless-stopped`, and Docker starts on boot.                                                                                                                                                             |

## Restore drill log

| Date | Backup restored | Duration | By  |
| ---- | --------------- | -------- | --- |
|      |                 |          |     |
