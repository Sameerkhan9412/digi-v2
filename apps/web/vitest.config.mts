import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Unit tests for web helpers and pure component logic (no DOM rendering). */
export default defineConfig({
  resolve: {
    // Mirror the tsconfig `@/*` path alias.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
