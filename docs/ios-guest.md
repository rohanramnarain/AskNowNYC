# AskNowNYC for iPhone

On first launch, choose Sign in, Create account, or Continue as guest. Returning users open directly to Chat. Type a question, choose an address suggestion, open a result or its map, and browse the tool catalog on the same screen. Four illustrated categories jump to the corresponding lists below. The catalog uses the shared capability registry. About contains the legal notice, project credits, and a direct link to [donate to BetaNYC](https://www.beta.nyc/donate/). Settings contains account controls and the text-size preference. The tab bar keeps the chat alive while you visit settings.

Vite builds the guest web bundle into `.cache/ios-dist`. Capacitor copies it into the native target. The guest target uses bundled snapshots for local lookups and the native share sheet for result links. The bundle ID is `com.asknownyc.app`.

## Build locally

Download the Apple app configuration for `com.asknownyc.app` in Firebase Console under Project settings → Your apps. Save it as `ios/App/App/GoogleService-Info.plist` before building the native target. The Xcode project already includes that path. Maintainers use the existing `asknownyc` project. For an independent build, use your own Firebase project and enable Email/Password under Authentication.

Use Node 22 or newer and full Xcode 26 or newer, subject to the current App Store upload requirement. Use the native project in `ios/App` with Swift Package Manager. The guest target currently requires iOS 17 or newer because the lookup workers use WebKit’s compression streams for packaged gzip files. [Capacitor iOS setup](https://capacitorjs.com/docs/v8/ios) · [WebKit API support](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/)

```sh
npm ci
npm run build:ios
npm run open:ios
```

Select an iPhone and a signing team in Xcode, then Run. For a build check without Xcode, run `npm run build -- --mode ios` to produce the guest web bundle and `npm run preview -- --mode ios` to serve it locally.

The app packages the address index, law index, and existing public snapshot files. Those lookups can read bundled files with an empty cache. Live source pages, the optional semantic model, and the publisher-hosted Outdoor Heat CSVs still need a connection on first use. Bundled snapshots reflect the app build date and their own source dates.

## Accounts, location and dictation

The iPhone app is registered as `com.asknownyc.app` in the existing `asknownyc` Firebase project. Email/password sign-in, registration, password reset, sign-out, and account deletion use the Firebase Authentication Apple SDK. Guest access works offline. Sign-in and account changes require a connection. Lookups and watchlists stay local for both modes. [Firebase email/password authentication](https://firebase.google.com/docs/auth/ios/password-auth)

Use **Use my location** to request a single location fix. **Not now** skips the introduction and leaves the control available. The app checks the point against bundled borough polygons and uses it for questions such as “Which playgrounds are near me?” Clear the saved place to remove it. Exact coordinates require opting in when sharing a result.

Tap **Dictate** to request microphone and speech access. Recognition requires on-device support for the iPhone’s current language. Tap **Stop**, edit the transcript, and tap **Ask**. **Use suggestion** copies the displayed question into the field for editing before submission.

## Run the guest smoke test

In Xcode, use Product → Test on an iPhone simulator to check launching into Chat, submitting a question, opening the watchlist, and retaining the answer while changing text size in Settings.

With Playwright and its WebKit browser installed, run `node scripts/check-ios-guest.mjs` after building the guest bundle. For a standalone Playwright installation, set `ASKNOWNYC_PLAYWRIGHT` to its `index.mjs` path. The test runs with an empty browser cache in offline mode, serves only bundled files, and inspects calls to a simulated iOS sharing bridge.

## Check on a physical iPhone

1. Install from Xcode on a device with no previous app data. Turn on airplane mode and launch. Ask a reviewed law question and open its citation card. Try address autocomplete and a nearby playground lookup with `360 Adams St, Brooklyn`. Check the map and a source card.
2. Tap Share and confirm the iOS sheet opens. Copy the default link and verify it uses `https://asknownyc.web.app/` without the entered street address. Enable the exact-address option and check that only the opted-in link includes it. Cancel the sheet and confirm nothing is copied.
3. Turn connectivity back on. Open an official citation and confirm it leaves the app for the system browser. Inspect network requests while typing and running both questions. Public asset requests must use fixed URLs with no query text, address, or coordinates.
4. Check VoiceOver, keyboard dismissal, and layout around the screen edges. Confirm the same question and map results after closing and reopening the app in airplane mode.

Inbound Universal Links are a later milestone. Public HTTPS links sent by the guest build open the web result today.

## Visual assets

The Home Screen icon places the favicon’s three chartreuse bars on a full-bleed forest-green field. The launch and in-app marks use the original badge silhouette. The four category tiles share a single bundled photo atlas produced with the built-in image generator. [Category artwork](../src/assets/ios/city-categories.webp)

<details><summary>Category artwork prompt</summary>

Create one square editorial photo contact sheet, a two-by-two tile atlas for a New York field guide. Four equally sized square photos touch at the middle axes, without gutters, borders, or lettering. Brooklyn brownstone stoops in coral, an elevated train on a viaduct in chartreuse, a park path and bench in lavender, and municipal building columns in blue. Use high-contrast editorial street photography, light film grain, centered subjects and tight crops for small horizontal thumbnails.

</details>
