import { applyD1Migrations, env } from 'cloudflare:test';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
if (env.CRASH_DB) await applyD1Migrations(env.CRASH_DB, env.TEST_CRASH_MIGRATIONS);
