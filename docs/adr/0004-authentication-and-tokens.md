# ADR-0004: Authentication and token design

- **Status:** Accepted (implemented in Phase 1a)
- **Date:** 2026-11-08
- **Hat:** System architect (security model)

## Context

Web and Android must sign in the same way against the same API. Sign-in methods are email OTP and Google. The API must stay stateless (ADR-0002). The brief's data model lists the NextAuth adapter tables (`Account`, `Session`, `VerificationToken`), but it also says the API owns auth with its own JWTs, and those two choices conflict.

## Decision

**The API owns authentication. NextAuth is not used.**

| Concern         | Design                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email OTP       | `POST /auth/otp/request` creates a 6-digit code (CSPRNG), stores **only an HMAC-SHA256 hash** in `EmailOtp`, and queues the email to the worker. Valid 10 min, 1 resend / 60 s, 5 wrong attempts per code, 5 codes per email per hour (Redis counters + DB). The response is the same whether or not the email exists.                                                                                                                                                                                                 |
| OTP verify      | `POST /auth/otp/verify` checks the hash in constant time, marks it used, finds or creates the `User` (role `BUYER`), sets `emailVerified`, and issues tokens.                                                                                                                                                                                                                                                                                                                                                          |
| Google          | The client obtains a Google **ID token** (web: Google Identity Services; Android: Credential Manager). `POST /auth/google` verifies it with `google-auth-library` against the allow-list `GOOGLE_CLIENT_IDS` (web + Android), requires `email_verified`, and links by verified email. Linked identities go in an **`OAuthAccount`** table (`provider`, `providerAccountId`, `userId`), which replaces NextAuth's `Account`. `Session` and `VerificationToken` are dropped: `RefreshToken` and `EmailOtp` replace them. |
| Access token    | JWT (HS256, `JWT_ACCESS_SECRET`), **15 min**, claims `sub`, `role`, `companyId`, `jti`. Sent as `Authorization: Bearer`.                                                                                                                                                                                                                                                                                                                                                                                               |
| Refresh token   | 256-bit opaque random string, **30 days**, stored as a SHA-256 hash in `RefreshToken` (`userId`, `familyId`, `deviceName`, `platform`, `expiresAt`, `revokedAt`, `replacedById`). **Rotated on every refresh.** Presenting an already-rotated token is treated as theft and revokes the whole family (that device).                                                                                                                                                                                                    |
| Logout          | `POST /auth/logout` revokes the current family. "Log out of all devices" revokes every family for the user.                                                                                                                                                                                                                                                                                                                                                                                                            |
| Roles           | `BUYER` (default), `SELLER` (after onboarding), `ADMIN`. Enforced in the API by a global JWT guard plus `@Roles()` / `@Public()` decorators. Ownership is checked in services. Blocked users (`isBlocked`) are rejected at refresh and by the guard.                                                                                                                                                                                                                                                                   |
| Web storage     | The Next.js app acts as a thin backend-for-frontend. Its route handlers call the API and set both tokens as `httpOnly; Secure; SameSite=Lax` cookies (never `localStorage`). Server components forward the access token. Middleware refreshes on expiry. Mutating route handlers check `Origin` against the site URL (CSRF defence on top of SameSite).                                                                                                                                                                |
| Android storage | EncryptedSharedPreferences / DataStore. An OkHttp `Authenticator` refreshes on 401.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Abuse           | Per-IP and per-email/user rate limits (`@nestjs/throttler` with Redis storage), uniform responses, audit logging of sign-ins with `requestId`.                                                                                                                                                                                                                                                                                                                                                                         |

A role change (for example becoming a `SELLER`) takes effect at the next refresh, which is at most 15 minutes away. The onboarding endpoint returns fresh tokens immediately.

## Consequences

- Identical flows for web and Android, and no server sessions, so the API scales horizontally.
- Short-lived JWTs can't be revoked before expiry. The 15-minute window is accepted, and blocking a user also revokes their refresh families.
- The Phase 1a schema uses `OAuthAccount` instead of the NextAuth tables. This is a deliberate deviation from the brief's model list.
- Secrets (`JWT_ACCESS_SECRET`, `OTP_HMAC_SECRET`, Google client IDs) are validated at startup and differ per environment.

## Implementation notes (Phase 1a)

These refine the decision above. They do not change it.

1. **Reuse grace window.** Browsers fire parallel requests, so two tabs (or a middleware refresh racing a route handler) can present the same refresh token within milliseconds. A rotated token presented again within **30 s** returns `REFRESH_TOKEN_ALREADY_ROTATED` (401) _without_ revoking the family, and the caller keeps using the newer token. After 30 s, reuse is treated as theft: the family is revoked and the API returns `REFRESH_TOKEN_REUSED`. Rotation claims the old token with a conditional update (`WHERE revokedAt IS NULL`), so only one concurrent refresh can win.
2. **Blocking is enforced at sign-in and refresh, not per request.** The access-token guard stays stateless (no DB or Redis lookup). A blocked user keeps API access for at most the remaining access-token lifetime (≤ 15 min), and their next refresh revokes the family with `ACCOUNT_BLOCKED`. The Phase 2 admin "block user" action will also revoke every family immediately. This supersedes "rejected by the guard" in the table above.
3. **Default-deny guard.** Every route requires a valid access token unless it is marked `@Public()`. Public routes still read a valid token when one is sent (viewer-dependent responses) and ignore invalid ones. Guard order: JWT → rate limit (per user when known, otherwise per IP, Redis-backed, fails open) → roles.
4. **OTP rows** are superseded rather than deleted: a new code sets the previous unused code's `expiresAt` to now. Only the newest unused code is checked, and attempts count against that code.
5. **Web BFF.** Route handlers `/api/auth/{otp/request, otp/verify, google, logout}` and `/api/account/profile` validate input with the shared Zod schemas, check `Origin`, call the API, and set or clear the `dm_at` / `dm_rt` cookies. The browser never sees a token. `middleware.ts` refreshes an access token that is expired or within 30 s of expiry, passes the new cookie to server components in the same request, and redirects signed-out users away from `/seller`, `/buyer`, `/admin`, `/messages` and `/account`.
6. **Open item:** per-IP rate limits on BFF-proxied calls see the web server's IP unless the API trusts it as a proxy. Before launch, run the web→API hop through the gateway, or set `TRUST_PROXY_HOPS` so the forwarded client IP is used (Phase 2 deploy work).

## Addendum: optional password sign-in (2026-11-22)

Email codes and Google stay the default and the only way to create an account. A signed-in user
can add a password (`PUT /auth/password`) and from then on sign in with either
(`POST /auth/password/login`). The result is the same token pair, so nothing downstream changes.

- **Hashing:** Node's built-in `scrypt` (N=2^15, r=8, p=1, 16-byte salt), stored as
  `scrypt$N$r$p$salt$hash` so the cost can be raised later. No new dependency.
- **Enumeration:** an unknown email, a code-only account and a wrong password all return the same
  `INVALID_CREDENTIALS` and burn the same CPU (decoy hash).
- **Brute force:** 5 requests a minute per IP, and after 5 wrong passwords in a row password
  sign-in pauses for 15 minutes (`PASSWORD_LOGIN_LOCKED`). The email code is not affected, so a
  locked user, or one who forgot the password, is never shut out. "Forgot password" is simply
  "sign in with a code, then set a new one".
- **Changing it** needs the current password. Setting the first one needs only a valid session.
- **Not done:** changing the password does not sign out other devices; a "Log out of all devices"
  button covers that today.
