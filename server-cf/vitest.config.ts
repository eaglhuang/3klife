/**
 * Worker 整合測試（doc_spec_1621 第 2 章）：@cloudflare/vitest-plugin 在 Miniflare 跑 DO、D1、KV、R2 模擬。
 * 測試金鑰只從 test/fixtures/*.test-only.json 讀，不放任何真金鑰。
 */
import { readFileSync } from 'node:fs';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
    const migrations = await readD1Migrations('./migrations/d1');
    const crashMigrations = await readD1Migrations('./migrations/crash');
    const keys = JSON.parse(readFileSync('./test/fixtures/jwt-keys.test-only.json', 'utf8')) as Record<string, string>;
    return {
        // repo 根目錄的 tsconfig.json 繼承 Cocos 產生的 temp/tsconfig.cocos.json（CI 上沒有），共用檔一律改用本工作區的設定
        tsconfig: './tsconfig.json',
        plugins: [
            cloudflareTest({
                wrangler: { configPath: './wrangler.toml' },
                miniflare: {
                    bindings: {
                        TEST_MIGRATIONS: migrations,
                        TEST_CRASH_MIGRATIONS: crashMigrations,
                        JWT_SIGNING_KEY: keys.JWT_SIGNING_KEY,
                        JWT_SIGNING_KEY_PREV: keys.JWT_SIGNING_KEY_PREV,
                        ENV: 'test',
                    },
                },
            }),
        ],
        test: {
            setupFiles: ['./test/apply-migrations.ts'],
        },
    };
});
