#!/usr/bin/env node
/**
 * 部署前檢查（PROG-2-11677，doc_spec_1616 SRV-08 第 4 章）：只讀設定，不連 Cloudflare。
 *
 * 用法：node scripts/check-deploy-ready.mjs <staging|production>
 * 條件：環境變數 CLOUDFLARE_API_TOKEN、CLOUDFLARE_ACCOUNT_ID 都有值，且 wrangler.toml 該環境的 D1、KV id 不是全 0 的佔位值。
 * 結果寫到 GITHUB_OUTPUT 的 ready=true|false；缺的項目印成 ::notice::，不印任何祕密內容。
 * 未就緒時工作流只做 dry-run 打包、不部署，所以帳號建好之前合併到 master 不會失敗。
 *
 * Unity 對照：像 Build 前的 Preflight 檢查清單，缺簽章金鑰就只出開發版，不上架。
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
if (target !== 'staging' && target !== 'production') {
    console.error('用法：node scripts/check-deploy-ready.mjs <staging|production>');
    process.exit(2);
}

/** 取出某環境區塊的 database_id 與 KV id（production＝最上層，staging＝[env.staging.*]） */
export function idsOf(toml, env) {
    const ids = [];
    let section = '';
    for (const raw of toml.split('\n')) {
        const line = raw.trim();
        const head = line.match(/^\[\[?([^\]]+)\]\]?$/);
        if (head) {
            section = head[1];
            continue;
        }
        const inEnv = env === 'production' ? !section.startsWith('env.') : section.startsWith(`env.${env}.`);
        if (!inEnv) continue;
        const kv = line.match(/^(database_id|id)\s*=\s*"([^"]*)"/);
        if (kv && (section.endsWith('d1_databases') || section.endsWith('kv_namespaces'))) ids.push({ section, key: kv[1], value: kv[2] });
    }
    return ids;
}

/** 佔位值：空白，或只有 0 與連字號、最後至多一位數字（例：00000000-0000-0000-0000-000000000001） */
export function isPlaceholder(value) {
    return !value || /^[0-]*[0-9]$/.test(value);
}

const here = dirname(fileURLToPath(import.meta.url));
const toml = readFileSync(join(here, '..', 'wrangler.toml'), 'utf8');
const missing = [];
for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    if (!process.env[name]) missing.push(`GitHub 祕密 ${name} 尚未設定`);
}
const ids = idsOf(toml, target);
if (ids.length === 0) missing.push(`wrangler.toml 找不到 ${target} 的 D1／KV 設定`);
for (const { section, key, value } of ids) {
    if (isPlaceholder(value)) {
        missing.push(`wrangler.toml [${section}] ${key} 還是佔位值`);
    }
}

const ready = missing.length === 0;
for (const m of missing) console.log(`::notice::${target} 尚未就緒：${m}`);
console.log(ready ? `${target} 部署條件齊全` : `${target} 未就緒，只做 dry-run 打包`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `ready=${ready}\n`);
