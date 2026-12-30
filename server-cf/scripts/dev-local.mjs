#!/usr/bin/env node
/**
 * 本機獨立伺服器（PROG-2-12496）：`npm run dev`
 *
 * 1. 沒有 .dev.vars 就產生一份：ENV=development，JWT_SIGNING_KEY 是這台電腦隨機產生的本機專用金鑰
 *    （.dev.vars 已列入 .gitignore，不進 repo；正式金鑰一律用 wrangler secret put，跟這份無關）。
 * 2. 套用本機 D1 遷移（資料存在 .wrangler/state，刪掉這個資料夾就是全新的伺服器）。
 * 3. 把目前的配表包發布進本機伺服器（tools_node/build-server-config.ts --local，PROG-2-12523），伺服器才能依 configVer 重演；
 *    要在專案根目錄裝過套件，失敗只警告、照常啟動。
 * 4. 在 http://127.0.0.1:8787 啟動伺服器（PORT 環境變數可改埠號）。
 * 好了之後另開一個終端機跑 `npm run dev:smoke` 確認接得起來。
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const devVars = join(root, '.dev.vars');
const port = process.env.PORT || '8787';
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

if (!existsSync(devVars)) {
    writeFileSync(devVars, [
        '# 本機伺服器專用（scripts/dev-local.mjs 產生）；不進 repo，刪掉會重新產生',
        'ENV=development',
        `JWT_SIGNING_KEY=${randomBytes(32).toString('hex')}`,
        '',
    ].join('\n'), 'utf8');
    console.log('已產生 .dev.vars（本機專用金鑰）');
}

const migrate = spawnSync(npx, ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local'], { cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32' });
if (migrate.status !== 0) {
    console.error('本機資料庫遷移失敗，伺服器沒有啟動');
    process.exit(migrate.status ?? 1);
}

const repoRoot = join(root, '..');
const publish = spawnSync(npx, ['ts-node', '--transpile-only', '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js',
    '--project', 'tsconfig.test.json', 'tools_node/build-server-config.ts', '--local'], { cwd: repoRoot, env, stdio: 'inherit', shell: process.platform === 'win32' });
if (publish.status !== 0) console.warn('配表包沒有發布進本機伺服器（伺服器照常啟動，但不會重演用到配表的命令）');

console.log(`本機伺服器啟動中：http://127.0.0.1:${port}`);
const dev = spawn(npx, ['wrangler', 'dev', '--local', '--ip', '127.0.0.1', '--port', port], { cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32' });
dev.on('exit', (code) => process.exit(code ?? 0));
