# Android app — run, build APK / AAB (Windows)

The phone app is in `mobile/` (Expo SDK 58, React Native, expo-router, TypeScript).
App id: `com.travelwithshare.app` · version `1.0.0` (versionCode 1) in `mobile/app.json`.

## 1. Prerequisites
- Node.js 22+ and Yarn 1 (see WINDOWS_SETUP.md).
- For cloud builds: a free account at https://expo.dev.
- For local builds only: **Android Studio** (includes the Android SDK) and **JDK 17**
  (Android Studio → Settings → Build Tools → Gradle → Gradle JDK = 17). Set `ANDROID_HOME`
  to `%LOCALAPPDATA%\Android\Sdk`.

## 2. Configure
```powershell
cd mobile
yarn install
copy .env.example .env
```
Edit `mobile\.env`:
```dotenv
# Phone on the same Wi-Fi as your laptop: use the laptop's LAN IP (ipconfig -> IPv4 Address)
EXPO_PUBLIC_BACKEND_URL=http://192.168.1.10:8001
# Android emulator: http://10.0.2.2:8001 · production: https://api.your-domain.com
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=yyyyyyyy.apps.googleusercontent.com
```
Start the backend so phones can reach it: `python -m uvicorn server:app --host 0.0.0.0 --port 8001`
and allow port 8001 in Windows Firewall. Put the same client IDs (comma-separated) in
`backend\.env` → `GOOGLE_OAUTH_CLIENT_IDS`.

**Google sign-in client IDs** (console.cloud.google.com → Credentials → OAuth client ID):
- *Web application* → `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
- *Android* → package `com.travelwithshare.app` + SHA-1 of the key that signs your APK/AAB
  (EAS: `npx eas-cli credentials -p android` shows it; local: `keytool -list -v -keystore your.keystore`;
  Play Store: Play Console → App integrity → App signing key SHA-1 — add **both** upload and app-signing SHA-1s
  as separate Android clients) → `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`

## 3. Run during development
```powershell
cd mobile
npx expo start            # scan the QR with the Expo Go app, or press "a" for an emulator
npx expo start --web      # phone UI in the browser
```
Expo Go limits: push notifications and your-own-Google sign-in need an installed build
(APK / development build). Maps and all other features work in Expo Go.

## 4. Build in Expo's cloud (EAS) — easiest on Windows
1. Edit `mobile\eas.json` → each profile's `env`: set `EXPO_PUBLIC_BACKEND_URL` to your server and
   add the `EXPO_PUBLIC_GOOGLE_*` client IDs (EAS does not read your local `.env`).
2. `mobile\app.json`: set `expo.owner` to **your** Expo username (currently `srohitspawar`), and
   replace `your-domain.com` in `android.intentFilters` with your website domain (share links).
   To start a fresh Expo project instead: delete `expo.extra.eas.projectId` and run `npx eas-cli init`.
3. Build:
```powershell
cd mobile
npx eas-cli login
npx eas-cli build -p android --profile preview      # .apk  — install directly on phones
npx eas-cli build -p android --profile production   # .aab  — upload to Google Play
```
EAS creates and stores the signing keystore on first build (keep the Expo account — every
update must use the same key). Optional Google Maps on Android: `npx eas-cli env:create --name GOOGLE_MAPS_ANDROID_API_KEY --value <key> --environment production`.

## 5. Build locally (no Expo cloud)
```powershell
cd mobile
npx expo prebuild -p android --clean          # generates the native android\ folder
cd android
.\gradlew.bat assembleRelease                 # APK -> android\app\build\outputs\apk\release\app-release.apk
.\gradlew.bat bundleRelease                   # AAB -> android\app\build\outputs\bundle\release\app-release.aab
```
Release signing for local builds: create a keystore once
`keytool -genkeypair -v -storetype PKCS12 -keystore travelwithshare.keystore -alias tws -keyalg RSA -keysize 2048 -validity 10000`,
put it in `android\app\`, then add to `android\gradle.properties`:
`MYAPP_UPLOAD_STORE_FILE=travelwithshare.keystore`, `MYAPP_UPLOAD_KEY_ALIAS=tws`,
`MYAPP_UPLOAD_STORE_PASSWORD=...`, `MYAPP_UPLOAD_KEY_PASSWORD=...` and a `release` signingConfig in
`android\app\build.gradle` (see https://reactnative.dev/docs/signed-apk-android). Without it, the
release build is signed with the debug key (fine for testing, not for Play Store).
`EXPO_PUBLIC_*` values are read from `mobile\.env` at build time.

## 6. Push notifications on Android
Create a Firebase project → add Android app `com.travelwithshare.app` → download
`google-services.json` into `mobile\` and add `"googleServicesFile": "./google-services.json"` under
`expo.android` in app.json. Upload the FCM V1 service-account key in expo.dev → project →
Credentials → Android. The backend sends through Expo's push service automatically.

## 7. Before each Play Store upload
Increase `expo.android.versionCode` (and `expo.version`) in `mobile/app.json`. Play listing text,
data-safety answers, icon, feature graphic and screenshots are in `mobile/store/`.
Privacy policy and account deletion page: `https://<your-site>/privacy`.
