/*
 * 攻城模式驗證腳本（一個種子一個程序，不進遊戲）。
 * 需先套 docs/patches/siege-city-fall-r45.patch。
 * 用法（在專案根目錄）：
 *   npx ts-node -T -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js -P tsconfig.test.json tools_node/cloud-sim/siege-play.ts --seed=1001 [--save-at=3,1] [--outdir=siege-out]
 * 行為：玩家每季用 campaignSortiesLeft 次數出征，recordRivalCampaign 直接記勝攻打相鄰敵城（被圍一律不應戰），再 advanceSeason。
 * --save-at=N,M：peekPlayerSieges 出現 seasonsLeft 等於 N（或 M）時，把 createSnapshot() 寫成 --outdir 下 json，每個值各存一次。
 * 輸出：stdout 一行摘要。
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../..');
const BASE = path.join(ROOT, 'assets/scripts');
const RES = path.join(ROOT, 'assets/resources/data');
const arg = (k: string, d: string): string => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const SEED = Number(arg('seed', '1001'));
const SAVE_AT = arg('save-at', '').split(',').filter((x) => x !== '').map(Number);
const OUTDIR = path.resolve(process.cwd(), arg('outdir', 'siege-out'));
const SEASONS = 40;
const PLAYER = 'player';
const SEAT = 'sili';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { GameSession } = require(`${BASE}/core/managers/GameSession`);
const { createRivalWorld } = require(`${BASE}/core/systems/RivalNations`);
const { campaignSortiesLeft } = require(`${BASE}/core/systems/RivalCampaignQuota`);
const GEO: any = require(`${RES}/world-geo.v1.json`);
require(`${BASE}/core/systems/PreviewUrl`).setPreviewUrlSwitches(true); (globalThis as any).location = { search: '?worldTableOn=1&rivalGrowth=1' }; // r45 公開網址開關（不套丟城補丁）

const WIN = { win: true, playerStrength: 1, enemyStrength: 0, enemyLosses: 0, goldReward: 0, territoryGained: true, lines: [] };

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function main(): Promise<string> {
    const log = console.log; const warn = console.warn; const err = console.error;
    console.log = () => {}; console.warn = () => {}; console.error = () => {};
    let exc = '-';
    let seasons = 0, attacks = 0, lordSieges = 0, lost = 0;
    const saved: number[] = [];
    try {
        const session: any = new GameSession(SEED);
        session.setAutoSave(false);
        await session.setRivals(createRivalWorld());
        session.setRandomSource(mulberry32(SEED));
        session.setPlayerSeatId(SEAT);
        const cities = (): any => session._worldSave.worldCities ?? {};
        const mine = (): string[] => Object.keys(cities()).filter((id) => cities()[id].ownerId === PLAYER).sort();
        const enemyNeighbor = (): string | undefined => {
            const nations = new Set<string>();
            for (const pc of mine()) for (const road of GEO.roads) {
                const other = road.from === pc ? road.to : road.to === pc ? road.from : null;
                const owner = other ? cities()[other]?.ownerId : undefined;
                if (!owner || owner === PLAYER) continue;
                if (session.rivals.nations.find((n: any) => n.id === owner)?.fallen) continue;
                nations.add(owner);
            }
            return [...nations].sort()[0];
        };
        const seenWars = new Set<string>();
        let before = new Set<string>(mine());
        for (let q = 0; q < SEASONS; q++) {
            const season = session.gameTime.totalSeasonsElapsed;
            for (let left = campaignSortiesLeft(session.rivals, season); left > 0; left--) {
                const n = enemyNeighbor();
                if (!n) break;
                session.recordRivalCampaign([], n, WIN);
                attacks += 1;
            }
            await session.advanceSeason();
            seasons = q + 1;
            for (const w of session.peekLordWorldWars()) {
                if (w.defenderId !== PLAYER || w.attackerId === PLAYER || seenWars.has(w.warId)) continue;
                seenWars.add(w.warId);
                lordSieges += 1;
            }
            const now = new Set<string>(mine());
            for (const c of before) if (!now.has(c)) lost += 1;
            before = now;
            for (const s of session.peekPlayerSieges()) {
                if (!SAVE_AT.includes(s.seasonsLeft) || saved.includes(s.seasonsLeft)) continue;
                fs.mkdirSync(OUTDIR, { recursive: true });
                fs.writeFileSync(path.join(OUTDIR, `siege-seed${SEED}-left${s.seasonsLeft}.json`), JSON.stringify(session.createSnapshot()));
                saved.push(s.seasonsLeft);
            }
        }
    } catch (e: any) {
        exc = String(e?.stack ?? e).slice(0, 400);
    } finally {
        console.log = log; console.warn = warn; console.error = err;
    }
    return `seed=${SEED} seasons=${seasons} attacks=${attacks} lordSieges=${lordSieges} lost=${lost} saved=${JSON.stringify(saved)} outdir=${OUTDIR} exc=${exc}`;
}

main().then((s) => process.stdout.write(s + '\n'));
