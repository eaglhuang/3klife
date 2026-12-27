/* 天下守城頻率模擬（真 GameSession.advanceSeason 流程；守城結果以 WIN 表擲骰；出征以 SORTIE_WIN 擲骰）。
 * env:
 *   SIEGE_ROOT   遊戲 repo 根目錄（預設＝本檔上兩層）
 *   BEHAV        idle（不惹事）| sortie（偶爾出征，每季 SORTIE_P 機率打一座鄰國城）
 *   N            每出身局數（預設 5）；四出身 ×N 局
 *   SEED0        種子基底
 *   WIN          守城勝率 json（檔×敵將 → 勝率；缺項用 '*' 或 0.5）
 *   OUT          輸出 jsonl
 *   ARM          案名（只寫進輸出）
 *   GUAR=1       甲：第 2 年秋（季 6）～第 3 年底（季 11）沒被打，季 11 結束時注入一場弱攻（defense-tier-1）
 *   PACE0=1      丙：pace.minSeasons＝boldMinSeasons＝0（只在記憶體中改，不改檔；宣戰上限不變）
 *   REST=n       丁：war.restSeasonsAfterWar（預設 6；丁＝4）
 *   NODEF=1      診斷用：不守城（看戰事是否每季產生交戰紀錄）
 * 年份以「戰事宣戰季 startSeason」分桶（第 y 年＝ floor(startSeason/4)+1）。
 * 每局固定 _npcPlayerId（諸侯決策種子來自 clanUuid；預設隨機，會讓同種子結果不同）。
 * 執行（在遊戲 repo 根目錄，或另設 SIEGE_ROOT）：
 *   ARM=yi BEHAV=idle N=50 WIN=<win.json> OUT=<out.jsonl> npx ts-node --transpile-only \
 *     -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/cloud-sim/world-siege-frequency.ts
 * WIN 檔格式：{ "<守城檔 defense-tier-N>": { "<敵將 id>": 勝率, "*": 預設 } }
 */
import * as fs from 'fs';
import * as path from 'path';
const SIEGE: string = process.env.SIEGE_ROOT ?? path.resolve(__dirname, '../..');
const env = process.env;
const ARM = env.ARM ?? 'yi';
const BEHAV = env.BEHAV ?? 'idle';
const N = Number(env.N ?? 5);
const SEED0 = Number(env.SEED0 ?? 20261227);
const ORIGINS = (env.ORIGINS ?? 'gentry,merchant,soldier,monk').split(',');
const SORTIE_WIN = Number(env.SORTIE_WIN ?? 0.5);
const SORTIE_P = Number(env.SORTIE_P ?? 0.25);
const WIN: Record<string, Record<string, number>> = env.WIN ? JSON.parse(fs.readFileSync(env.WIN, 'utf8')) : {};
const OUT = env.OUT;
const SEASONS = 24;

const rules = require(path.join(SIEGE, 'assets/resources/data/lord-brain.v1.json'));
if (env.PACE0 === '1') { rules.pace.minSeasons = 0; rules.pace.boldMinSeasons = 0; }
if (env.REST !== undefined) rules.war.restSeasonsAfterWar = Number(env.REST);

const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const origErr = console.error; console.error = () => {}; console.warn = () => {};

const { GameSession, InMemoryRosterStore } = require(path.join(SIEGE, 'assets/scripts/core/managers/GameSession'));
const { setWorldTableOnForTest } = require(path.join(SIEGE, 'assets/scripts/core/world/CityStartOwners'));
const { yearEndDefenseTierFor, DEFAULT_YEAR_END_DEFENSE } = require(path.join(SIEGE, 'assets/scripts/core/systems/YearEndDefense'));
const { PLAYER_LORD_ID } = require(path.join(SIEGE, 'assets/scripts/shared/lords/WorldState'));
const { seasonYearOf } = require(path.join(SIEGE, 'assets/scripts/shared/lords/PlayerWarPace'));

async function runOne(origin: string, seed: number): Promise<any> {
    setWorldTableOnForTest(true);
    const rng = seeded(seed);
    const s: any = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' }]));
    s.setAutoSave(false);
    s.setRandomSource(rng);
    s.setPlayerOriginId(origin);
    s._npcPlayerId = `sim-${seed}`; // clanUuid 決定諸侯決策種子；預設是隨機值，這裡固定，否則同種子結果不同
    const sieges: any[] = [];
    const sorties: any[] = [];
    let guaranteed = false;
    const forced: Record<string, string> = {};
    for (let season = 0; season < SEASONS; season++) {
        // 玩家出征（偶爾）
        if (BEHAV === 'sortie' && rng() < SORTIE_P) {
            const nations = (s._rivals?.nations ?? []).filter((n: any) => !n.fallen && n.id !== PLAYER_LORD_ID);
            if (nations.length) {
                const pick = nations[Math.floor(rng() * nations.length)];
                const won = rng() < SORTIE_WIN;
                if (won) s._captureCity(pick.id, { territoryGained: true });
                sorties.push({ season, target: pick.id, won });
            }
        }
        // 守城：每個待守的天下守城戰當季結算
        for (let guard = 0; guard < 4; guard++) {
            const p = s.pendingLordDefense();
            if (!p) break;
            const war = s.peekLordWorldWar(p.warId);
            const startSeason: number = war?.startSeason ?? season;
            const tier = forced[p.warId] ?? yearEndDefenseTierFor(seasonYearOf(season), DEFAULT_YEAR_END_DEFENSE).encounterId;
            const row = WIN[tier] ?? {};
            const pw = row[p.generalId] ?? row['*'] ?? 0.5;
            const won = rng() < pw;
            const attackerLoss = war ? Math.round((war.attackerTroops ?? 0) * 0.3) : 0;
            if (env.NODEF !== '1') s.recordLordWorldDefense(p.warId, won, attackerLoss, 0, true); // NODEF=1：診斷用，不守城，看戰事每季的交戰紀錄
            sieges.push({ season, startSeason, year: seasonYearOf(startSeason) + 1, tier, lord: p.nationId, general: p.generalId, won, warId: p.warId, forced: !!forced[p.warId] });
        }
        await s.advanceSeason();
        if (env.GUAR === '1' && !guaranteed && season === 11) {
            // 甲（季 11 的世界 tick 之後注入，宣戰季記 11，下一圈守城檢查時待守）：第 2 年秋（季 6）到第 3 年底（季 11）若沒有諸侯打玩家，注入一場弱攻
            const hit = (s._worldSave.worldWars ?? []).some((w: any) => w.attackerId !== PLAYER_LORD_ID && w.defenderId === PLAYER_LORD_ID && w.startSeason >= 6 && w.startSeason <= 11);
            if (!hit) {
                const save = s._worldSave;
                const cities = save.worldCities ?? {};
                const playerCity = Object.keys(cities).find((id) => cities[id].ownerId === PLAYER_LORD_ID);
                const mapRoads: any[] = require(path.join(SIEGE, 'assets/resources/data/world-geo.v1.json')).roads;
                const adj = (cid: string): string[] => mapRoads.filter((r: any) => r.from === cid || r.to === cid).map((r: any) => (r.from === cid ? r.to : r.from));
                const nbr = playerCity ? adj(playerCity).map((c) => cities[c]?.ownerId).filter((o) => o && o !== PLAYER_LORD_ID && !(s._rivals.nations.find((n: any) => n.id === o)?.fallen)) : [];
                const attackerId = nbr[0] ?? (s._rivals.nations as any[]).find((n: any) => !n.fallen && n.id !== PLAYER_LORD_ID)?.id;
                if (playerCity && attackerId) {
                    const wid = `guar-${season}`;
                    save.worldWars = [...(save.worldWars ?? []), { warId: wid, attackerId, defenderId: PLAYER_LORD_ID, cityId: playerCity, startSeason: season, attackerTroops: 500, officerIds: [], allies: [], rounds: [] }];
                    forced[wid] = 'defense-tier-1';
                }
            }
            guaranteed = true;
        }
    }
    // 季末還剩的戰事（沒被守到就是 0）；另記存檔終局的宣戰紀錄，供和 sieges 對照（存檔會裁切）
    const wars = (s._worldSave.worldWars ?? []).filter((w: any) => w.attackerId !== PLAYER_LORD_ID && w.defenderId === PLAYER_LORD_ID);
    setWorldTableOnForTest(null);
    return { arm: ARM, behav: BEHAV, origin, seed, sieges, sorties, endWars: wars.map((w: any) => ({ season: w.startSeason, lord: w.attackerId, outcome: w.outcome ?? 'active', roundSeasons: (w.rounds ?? []).map((r: any) => r.season) })) };
}

async function main() {
    const lines: string[] = [];
    for (const origin of ORIGINS) for (let k = 0; k < N; k++) {
        const seed = SEED0 + k * 7919 + ORIGINS.indexOf(origin) * 104729;
        const r = await runOne(origin, seed);
        lines.push(JSON.stringify(r));
    }
    if (OUT) fs.writeFileSync(OUT, lines.join('\n') + '\n'); else process.stdout.write(lines.join('\n') + '\n');
    origErr('done', lines.length);
}
main().then(() => process.exit(0)).catch((e) => { origErr('FATAL', e); process.exit(1); });
