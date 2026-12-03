import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

// Security rules tests. Run them with `npm run test:rules`, which starts the emulators.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    // All files share one emulator instance, so they must not run in parallel.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
