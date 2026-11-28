import { react } from '@digimart/config/eslint/react';

export default [
  { ignores: ['.expo/**', 'metro.config.js', 'expo-env.d.ts'] },
  ...react({ tsconfigRootDir: import.meta.dirname }),
];
