// Dynamic Expo config: app.json + the Google Maps Android key injected at build time.
// GOOGLE_MAPS_ANDROID_API_KEY comes from the EAS build environment — never commit it.
module.exports = ({ config }) => {
  const androidMapsKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || "").trim();
  return {
    ...config,
    plugins: [...(config.plugins || []), ["react-native-maps", androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}]],
    extra: { ...(config.extra || {}), googleMapsNative: Boolean(androidMapsKey) },
  };
};
