// Dynamic Expo config: app.json + values that come from the EAS build environment and are never committed.
//  - GOOGLE_MAPS_ANDROID_API_KEY: Google maps on Android. Without it the free map is used.
//  - GOOGLE_SERVICES_JSON: Firebase file for alerts on Android. Without it the app works, but alerts only show inside it.
module.exports = ({ config }) => {
  const androidMapsKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || "").trim();
  const firebase = (process.env.GOOGLE_SERVICES_JSON || "").trim();
  return {
    ...config,
    android: { ...config.android, ...(firebase ? { googleServicesFile: firebase } : {}) },
    plugins: [...(config.plugins || []), ["react-native-maps", androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}]],
    extra: { ...(config.extra || {}), googleMapsNative: Boolean(androidMapsKey) },
  };
};
