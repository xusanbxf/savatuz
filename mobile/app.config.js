// Over-the-air updates (expo-updates) served from the Savat site itself — no Expo account needed.
// The app checks https://www.savatmarket.uz/ota/<runtimeVersion>/<platform>/manifest.json on every launch,
// downloads a newer update in the background and uses it from the next launch.
// runtimeVersion = app version: bump "version" in app.json whenever native code changes (new APK needed then).
module.exports = ({ config }) => {
  const platform = process.env.OTA_PLATFORM === 'ios' ? 'ios' : 'android';
  const rv = config.version || '1.0.0';
  return {
    ...config,
    runtimeVersion: rv,
    updates: {
      url: `https://www.savatmarket.uz/ota/${rv}/${platform}/manifest.json`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
  };
};
