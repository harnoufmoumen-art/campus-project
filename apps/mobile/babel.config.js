module.exports = function (api) {
  api.cache(true);
  // tsconfig "paths" (@/*) are resolved natively by Expo's Metro config (SDK 50+).
  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'], // must stay last
  };
};
