# ADR-0019: Custom domains and on-demand TLS

- **Status:** Accepted
- **Date:** 2026-11-15
- **Hat:** System architect + DevOps engineer + Software engineer

## Context

Sellers on a Gold plan or above can show their website on their own domain (for example `www.acmeindustries.com`). Four things have to happen:

- The seller proves they control the domain.
- Visitors' traffic reaches us.
- A valid HTTPS certificate exists for that name.
- The site, its canonical URLs and its sitemap move to the new address.

[ADR-0017](0017-seller-site-engine.md) already routes any unknown host to the site engine and treats a custom domain as canonical once `domainVerifiedAt` is set. This ADR adds the connection flow and the certificates. It also covers seller subdomains, which until now needed a wildcard certificate.

## Decision

### Provider: Caddy on-demand TLS, behind a `DomainProvider`

The brief offers Vercel Domains, Cloudflare for SaaS or Caddy on-demand TLS, and asks for one behind an interface.

- **Chosen: Caddy on-demand TLS.** Staging already runs Caddy on a VPS and the API is not on Vercel.
  - It costs nothing extra.
  - It needs no vendor API.
  - It issues Let's Encrypt certificates on the first visit.
- **Interface.** `DomainProvider` has `cnameTarget`, `serverIp`, `check`, `activate` and `release`. Moving to Cloudflare for SaaS or Vercel Domains means writing another class; nothing else in the API changes.
- **For Caddy, `activate` and `release` do nothing.** What decides whether a certificate may be issued is a question Caddy asks the API, and the API's answer follows the database.

### Never issue a certificate for a name we do not own

On-demand TLS lets anyone who can send a request for any host name trigger certificate issuance, which exhausts Let's Encrypt's rate limits and can get the server blocked. Caddy's `on_demand_tls { ask … }` closes this:

- Before requesting a certificate, Caddy calls `GET /api/v1/sites/tls-allowed?domain=<host>`.
- The API answers 200 only for:
  - a **verified** custom domain, or its www/bare twin; or
  - an existing seller **subdomain** of the sites root domain (reserved labels like `www` excluded).
- Everything else gets 404, so no certificate is requested.
- The endpoint is public (the proxy calls it), throttled, and reveals only yes or no.

This also removes the wildcard-certificate requirement from ADR-0017. Each subdomain gets its own certificate through the same flow, so staging needs only a wildcard **DNS** record (`*.<root>` to the server). Let's Encrypt allows 50 new certificates per registered domain per week; if more sellers than that join in a week, switch subdomains to a wildcard certificate with the DNS challenge. The Caddyfile notes this.

### Connecting a domain

| Step                                | What happens                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /seller/site/domain {domain}` | Gold plan or above. Normalised (a pasted URL is reduced to its host). Platform names are refused (`DOMAIN_RESERVED`), and so is a domain, or its www/bare twin, held by another company (`DOMAIN_TAKEN`). A random token is generated.                                                         |
| The seller adds two DNS records     | **TXT** `_digimart-verify.<domain>` = `digimart-verify=<token>` proves ownership. **CNAME** `<domain>` to `sites.<root>` sends visitors to us. A bare domain cannot hold a CNAME, so the editor shows an A record to `SITES_SERVER_IP` when configured, otherwise suggests the `www.` version. |
| Verification                        | A worker job checks every 5 minutes for 72 hours after connecting; **Check now** in the editor checks immediately.                                                                                                                                                                             |
| On success                          | `domainVerifiedAt` is set, cached host resolutions are dropped, and the seller gets an in-app and email notification. The site's canonical host becomes the custom domain; the old subdomain redirects to it.                                                                                  |

- **Ownership is proven by the TXT record alone.**
  - Whether traffic already reaches us is reported but does not block verification. A proxied record, such as Cloudflare's orange cloud, is a common reason for that, and the certificate step simply waits until traffic arrives.
  - Not blocking also makes verification independent of how the seller's DNS provider handles CNAME flattening.
- **Plain-language errors.** A missing record and a wrong value give different messages. Neither is an HTTP error; the status shows them under the records.
- **Resolver outages are not the seller's fault.** If DNS lookups themselves fail, the job leaves the domain untouched and tries again.
- **Replacing or removing a domain.**
  - A new domain gets a new token and starts unverified.
  - Until it is verified the site keeps serving on the old address; once verified, the old subdomain redirects to the new domain.
  - Removing clears everything, and the site goes back to its Digimart 360 address.
- **Race safety.** The job's update is conditional on the domain being unchanged, so a seller swapping domains mid-check never gets a stale "verified" or a notification for the wrong domain.

### Edge routing

`infra/caddy/Caddyfile` gets a catch-all `https://` site with `tls { on_demand }` that proxies to the web app. The proxy preserves the `Host` header, so the Next.js middleware routes the request to the right site (or its placeholder). A matching `http://` block redirects plain HTTP to HTTPS; ACME challenges are answered before it runs.

### Configuration

- `SITES_CNAME_TARGET` (default `sites.<SITES_ROOT_DOMAIN>`) is the CNAME target.
- `SITES_SERVER_IP` (optional) is the A-record address for bare domains.
- Both are on the API, and the target is also on the worker.

## Consequences

- **Setup needed on the server** (documented in the deploy runbook):
  - A wildcard DNS record for the sites root domain.
  - A `sites.<root>` record pointing at the server.
  - Ports 80 and 443 open, which they already are.
- **No re-verification yet.** A verified domain stays verified even if the seller later removes the TXT record. Traffic simply stops reaching us if they remove the CNAME. A periodic re-check, with a warning to the seller, is a sensible later addition.
- **First visit to a new domain is slower.** The certificate is issued during the first TLS handshake. The editor warns that this happens on the first visit, and a seller can open the site once to warm it.
- **Production.** The staging `noindex` header lives in the shared Caddy snippet, so production must drop it for seller sites. That is part of the production-launch work.
- **Not covered.** Domain registration or purchase, email hosting for the domain, and automatic DNS configuration through registrar APIs.
