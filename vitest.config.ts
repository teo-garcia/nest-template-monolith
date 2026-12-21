import swc from 'unplugin-swc'
import { defineConfig } from 'vitest/config'

// Two projects, one coverage report: `pnpm coverage` runs both and prints a
// single total. `pnpm test` and `pnpm test:e2e` run one project each.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: { tsconfigPaths: true },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,js}'],
      exclude: [
        'src/generated/**',
        'src/**/*.spec.ts',
        'src/**/*.d.ts',
        'src/main.ts',
        'src/telemetry.ts',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          globals: true,
          environment: 'node',
          include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
          exclude: ['**/*.e2e-spec.ts', 'node_modules', 'dist'],
          testTimeout: 10_000,
          hookTimeout: 10_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          globals: true,
          environment: 'node',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['./test/global-setup.ts'],
          setupFiles: ['dotenv/config'],
          testTimeout: 60_000,
          hookTimeout: 60_000,
          teardownTimeout: 10_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
