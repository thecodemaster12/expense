import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// unit: plain Node (shared + client logic). worker: runs inside workerd with a local D1 per test file,
// migrated from migrations/ (seed rows included). Separate from vite.config.ts so tests don't boot the app.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/shared/**/*.test.ts', 'src/client/**/*.test.ts'] } },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: './wrangler.jsonc' },
            // DEV_AUTH_BYPASS: tests act as the local user; auth.test.ts passes its own env to test the real check
            miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations('migrations'), DEV_AUTH_BYPASS: '1' } },
          })),
        ],
        test: {
          name: 'worker',
          include: ['src/worker/**/*.test.ts'],
          setupFiles: ['./src/worker/test/apply-migrations.ts'],
        },
      },
    ],
  },
})
