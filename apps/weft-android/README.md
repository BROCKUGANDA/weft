# WEFT Android companion (Studio shell)

A thin, side-loadable Android wrapper that loads the deployed WEFT Studio console
(https://weft.aiazimara.com) in a WebView. It is **not** the Unity/PICO spatial
client (`apps/weft-spatial`) — that artifact needs the Unity 6 + PICO toolchain and
is not built here.

Package: `com.weft.studio` · minSdk 24 · targetSdk 35 · version 0.1.0

## Build

Requires JDK 17+ and the Android SDK (platform 35, build-tools 35).

```bash
cd apps/weft-android
echo "sdk.dir=C:/Users/<you>/AppData/Local/Android/sdk" > local.properties
gradle assembleRelease        # or ./gradlew assembleRelease
# -> app/build/outputs/apk/release/app-release.apk
```

The release build is signed with the debug key so it installs by side-loading; it is
not intended for Play distribution.

## Behaviour

- Loads `https://weft.aiazimara.com/`; links to other `*.aiazimara.com` hosts stay in
  the WebView, everything else opens in the system browser.
- HTTPS only (`usesCleartextTraffic="false"`, mixed content never allowed).
- Back button navigates WebView history first.
- Brand colors: `#07090D` ink, `#65E4D1` accent; launcher icon from the canonical
  emblem (`packages/glyph-assets/assets/brand/emblem.svg`).
