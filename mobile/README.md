# Travel With Share phone app

Expo app for Android and iPhone. It uses the same server and the same login (Clerk) as the website. There are no keys in it: the public login key comes from `/api/clerk/config`.

## One time, before the first test

1. **Clerk dashboard**, page **Native applications**: turn on the **Native API**, and under **Allowlist for mobile SSO redirect** add `travelwithshare://sso-callback`.
2. **Expo account** (free): the project is `@srohitspawar/travel-with-share`.

## Make the Android file (APK)

On a computer with Node.js, in this folder:

```bash
npm install -g eas-cli
yarn install
eas login
eas build -p android --profile preview
```

Say yes when it asks to make a keystore. The link at the end installs the app. After this first build, "Build from GitHub" on expo.dev works too, with base directory `mobile` and profile `preview`.

## Later

- **Alerts when the app is closed (Android):** make a Firebase project, add its `google-services.json` on expo.dev as a file variable called `GOOGLE_SERVICES_JSON`, and upload the FCM V1 key under Credentials. Without it, alerts show only inside the app.
- **iPhone:** needs a paid Apple Developer account, and Apple turned on as a login in Clerk. Then `eas build -p ios`.
- **Google maps on Android:** optional variable `GOOGLE_MAPS_ANDROID_API_KEY`. Without it the free map is used.

## Rules

- `src/lib/{types,goods,roadHelp,food,traffic,rideTime,useNow,format}.ts` are copies of the website's rules in `frontend/src`. Change both.
- Pages have the same addresses as the website, so alerts and links open the right page. An address the app does not have offers the website.
