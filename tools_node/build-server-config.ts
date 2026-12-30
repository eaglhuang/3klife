/**
 * 伺服器配表包發布工具（PROG-2-12523）
 *
 * 從 assets/resources/data 組出遊戲會用到的獎勵設定（基礎設定＋轉蛋池，武將表與支援卡表已代入），
 * 每一種組合算一個 configVer，寫到 server-cf/.server-config/config/<ver>/server-config.json（不進 repo）。
 * 組合要跟遊戲一模一樣，版本才對得上：
 *   - base：還沒載入轉蛋池（ServiceLoader 預設）
 *   - gacha：大廳轉蛋（LobbyScene，武將表＋支援卡）
 *   - destiny：開場宿命池（LobbyScene，只代武將表）
 *
 * 用法（在專案根目錄）：
 *   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/build-server-config.ts [--local]
 * --local：另外寫進本機伺服器（server-cf `npm run dev` 用的 R2 與 D1 config_versions）。
 * 正式環境上傳（wrangler r2 object put --remote、D1 寫 config_versions）是使用者本人的步驟，本工具不碰。
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { configVerOf, effectiveRewardConfig, SERVER_CONFIG_BUNDLE_VERSION, serverConfigObjectKey, type ServerConfigBundle } from '../assets/scripts/shared/api/ServerConfigBundle';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { buildRewardPools, type RosterMember } from '../assets/scripts/shared/reward/RewardRoster';
import { normalizeSupportCards } from '../assets/scripts/shared/support/SupportCardConfig';
import { supportCardItemMembers } from '../assets/scripts/core/gacha/SupportCardGachaView';

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'resources', 'data');
const OUT = path.join(ROOT, 'server-cf', '.server-config');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

export interface BuiltBundle { name: string; ver: string; bundle: ServerConfigBundle }

export function buildServerConfigBundles(): BuiltBundle[] {
    const base = normalizeRewardConfig(readJson('reward-config'));
    const gachaRaw = readJson('gacha-reward-pools');
    const generals = readJson('generals') as Array<{ id: string; gender?: string; rarityTier?: string; characterCategory?: string }>;
    // 與 LobbyScene._compactRoster 相同的欄位
    const roster: RosterMember[] = generals.map((g) => ({ id: g.id, gender: g.gender, rarityTier: g.rarityTier, characterCategory: g.characterCategory }));
    const items = supportCardItemMembers(normalizeSupportCards(readJson('academy-support-cards')).cards);
    const variants: Array<{ name: string; reward: ServerConfigBundle['reward'] }> = [
        { name: 'base', reward: base },
        { name: 'gacha', reward: effectiveRewardConfig(base, buildRewardPools(gachaRaw, roster, items)) },
        { name: 'destiny', reward: effectiveRewardConfig(base, buildRewardPools(gachaRaw, roster)) },
    ];
    return variants.map(({ name, reward }) => {
        const bundle: ServerConfigBundle = { v: SERVER_CONFIG_BUNDLE_VERSION, reward };
        return { name, ver: configVerOf(bundle), bundle };
    });
}

function main(): void {
    const local = process.argv.includes('--local');
    const built = buildServerConfigBundles();
    const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const cwd = path.join(ROOT, 'server-cf');
    const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
    for (const b of built) {
        const key = serverConfigObjectKey(b.ver);
        const file = path.join(OUT, key);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(b.bundle), 'utf8');
        console.log(`${b.name.padEnd(8)} ${b.ver}  pools=${b.bundle.reward.pools.length}  → ${path.relative(ROOT, file)}`);
        if (local) {
            execFileSync(npx, ['wrangler', 'r2', 'object', 'put', `3klife-content/${key}`, '--file', file, '--local'], { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
            execFileSync(npx, ['wrangler', 'd1', 'execute', 'DB', '--local', '--command',
                `INSERT OR IGNORE INTO config_versions (config_ver, manifest_md5, r2_prefix, published_at) VALUES ('${b.ver}', '', 'config/${b.ver}/', ${Date.now()})`],
            { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
        }
    }
    if (local) console.log('已寫進本機伺服器（server-cf/.wrangler/state）');
}

if (require.main === module) main();
