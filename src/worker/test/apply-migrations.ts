import { applyD1Migrations, type D1Migration } from 'cloudflare:test'
import { env } from 'cloudflare:workers'

// TEST_MIGRATIONS is a test-only binding (vitest.config.ts), so it's typed here rather than in the app's Env.
const { TEST_MIGRATIONS } = env as typeof env & { TEST_MIGRATIONS: D1Migration[] }

// Runs before each test file; only applies migrations not yet applied, so it's safe to repeat.
await applyD1Migrations(env.DB, TEST_MIGRATIONS)
