// Expo SDK 52+ detects npm workspaces automatically (watchFolders, nodeModulesPaths),
// so the default config already resolves packages/* in this monorepo.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
