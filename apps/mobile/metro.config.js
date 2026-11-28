// Metro in a pnpm monorepo: Expo's default config already watches the workspace root.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
