import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['packages/game/**/*.test.ts', 'apps/api/**/*.test.ts', 'tools/catalog/**/*.test.ts'] },
});
