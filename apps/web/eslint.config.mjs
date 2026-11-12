import { next } from '@digimart/config/eslint/next';

export default [
  { ignores: ['next-env.d.ts', 'vitest.config.mts'] },
  ...next({ tsconfigRootDir: import.meta.dirname }),
];
