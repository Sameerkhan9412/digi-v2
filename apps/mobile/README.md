# Digimart 360 mobile app

Expo (React Native) app for iOS and Android. It talks to the same API as the web app.
See `docs/adr/0027-mobile-app.md`.

## Run

```bash
pnpm install
pnpm --filter @digimart/api-client build && pnpm --filter @digimart/shared build
pnpm --filter @digimart/mobile dev      # then press a (Android) or i (iOS), or scan the QR with Expo Go
```

By default the app uses https://api.digimart360.in. For a local API set `EXPO_PUBLIC_API_URL`
(use your PC's LAN address, not `localhost`, on a phone) in `apps/mobile/.env`.

## Release builds

```bash
npx eas-cli build --platform android   # .aab for Google Play
npx eas-cli build --platform ios       # needs an Apple Developer account
```
