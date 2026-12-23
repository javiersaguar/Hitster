import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['packages/contracts/**/*.test.ts', 'packages/game/**/*.test.ts', 'apps/api/**/*.test.ts', 'tools/**/*.test.ts'] },
});
