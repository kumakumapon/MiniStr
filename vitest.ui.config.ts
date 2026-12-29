import { defineConfig } from 'vitest/config';

/** Integration tests execute the distribution bundle, including its startup code. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    // Each file transpiles the production chunks and starts fresh JSDOM realms.
    // Bound CPU and memory contention without extending the per-test deadline.
    maxWorkers: 2,
    testTimeout: 15_000,
  },
});
