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
  is a next step.
- **Push notifications** go through the Expo push service, which delivers to FCM (Android) and APNs
  (iOS), so the API and worker hold no Firebase or Apple keys. After sign-in the app registers its Expo
  push token (`POST /users/me/devices`, stored in `DeviceToken`, max 10 per account) and removes it on
  sign-out. The worker's `NotificationDispatcher` sends a push as the fourth channel next to email and
  in-app, honouring each user's per-type `push` preference; phones Expo reports as unregistered are
  deleted. Push is best effort and never fails the job. Tapping a notification opens the matching screen
  (`linkToRoute`). `PUSH_ENABLED=false` switches sending off. Push needs a real device and an Expo
  project id (`extra.eas.projectId`) with FCM/APNs credentials uploaded to Expo; until then the app skips
  registration quietly.

## Version 1 scope

Buyer: home, search (products, companies, buy leads), product and company pages, enquiry, post
requirement, sign-in. Seller: dashboard overview, latest enquiries, buy leads. Both: messages, flipbook.

## Not in version 1

Google sign-in, seller product editing and uploads, quotation builder, payments.
Sellers manage those on the website for now.

## Consequences

- Store builds use EAS Build; the Apple developer account, Google Play account, bundle ids
  (`in.digimart360.app`) and store assets are the owner's to provide.
- Expo SDK upgrades need a yearly pass; native modules stay limited to Expo-supported ones.
