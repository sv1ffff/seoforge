import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      // The published package is `src`. The release and build scripts are repo
      // tooling that never ships (package.json "files" is dist, README,
      // CHANGELOG and LICENSE); they are tested through their exports and by
      // running them, not counted here.
      exclude: ['scripts/**', 'coverage/**', 'dist/**', 'examples/**'],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
  },
});
