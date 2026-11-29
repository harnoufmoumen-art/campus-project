// Config plugin: limit the native ABIs compiled into an Android build.
//
// A React Native APK contains a copy of every native library per CPU type
// (arm64-v8a, armeabi-v7a, x86, x86_64). Shipping only arm64-v8a — the CPU
// of practically every phone sold since ~2017 — cuts a directly-installed
// APK by roughly 60 %. Play Store bundles (AAB) don't need this: Google Play
// already delivers only the user's ABI.
const { withGradleProperties } = require('expo/config-plugins');

/** @param {import('expo/config').ExpoConfig} config @param {{ abis?: string[] }} props */
module.exports = function withAndroidAbis(config, { abis = ['arm64-v8a'] } = {}) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((p) => !(p.type === 'property' && p.key === 'reactNativeArchitectures'));
    cfg.modResults.push({ type: 'property', key: 'reactNativeArchitectures', value: abis.join(',') });
    return cfg;
  });
};
