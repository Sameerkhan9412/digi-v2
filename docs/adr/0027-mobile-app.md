# ADR-0027: iOS and Android app with Expo (React Native)

- Status: Accepted
- Date: 2026-11-29

## Context

The brief planned a native Kotlin Android app (phase 6). The owner asked for iOS and Android together.
The API is already client-agnostic (token auth with refresh, cursor pagination, image variants,
generated OpenAPI client), so the question is only how to build the client.

## Decision

`apps/mobile` is an Expo (SDK 58) / React Native app using Expo Router, in the existing monorepo.

- **One codebase for both stores.** TypeScript, so it reuses `@digimart/api-client` (typed from the
  OpenAPI spec) and `@digimart/shared` instead of a second generated Kotlin client.
- **Auth** is the same email-OTP / password flow as the web app. Access and refresh tokens are kept in
  the OS keychain/keystore (`expo-secure-store`); a request that gets a 401 refreshes once (single
  flight) and retries. The refresh token is rotated by the API as usual.
- **Client platform.** `ClientPlatform` gains `IOS` (migration `20261129090000_ios_platform`), so
  sessions show as the right device. Deploy the migration and API before shipping the app build.
- **Flipbook** is shown in a WebView of the public viewer page. The viewer already does the 3D page
  turn, generated sounds and the spoken welcome with the browser APIs; a native copy would duplicate
  that. The WebView is limited to the site origin.
- **Chat** polls every few seconds (threads 15 s, open thread 5 s). Real-time over the WebSocket gateway
  and push notifications (FCM/APNs through `expo-notifications`) are the next steps.

## Version 1 scope

Buyer: home, search (products, companies, buy leads), product and company pages, enquiry, post
requirement, sign-in. Seller: dashboard overview, latest enquiries, buy leads. Both: messages, flipbook.

## Not in version 1

Push notifications, Google sign-in, seller product editing and uploads, quotation builder, payments.
Sellers manage those on the website for now.

## Consequences

- Store builds use EAS Build; the Apple developer account, Google Play account, bundle ids
  (`in.digimart360.app`) and store assets are the owner's to provide.
- Expo SDK upgrades need a yearly pass; native modules stay limited to Expo-supported ones.
