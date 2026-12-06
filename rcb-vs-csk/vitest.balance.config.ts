import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['scripts/*.bench.ts'], testTimeout: 600000 },
});
