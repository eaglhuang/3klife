/* 天下守城頻率模擬（真 GameSession.advanceSeason 流程；守城結果以 WIN 表擲骰；出征以 p=SORTIE_WIN 擲骰）。
 * env: ARM=jia|yi|bing  BEHAV=idle|sortie  N=每格局數  SEED0  MINSEASONS(丙用)  WIN=路徑 json  OUT=輸出 jsonl
 */
import * as fs from 'fs';
const SIEGE = '/tmp/claude-0/s/975033254750/scratchpad/siege';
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

// 丙：只調高來攻意願（pace.minSeasons / boldMinSeasons）；這是同一份規則表的記憶體值，不改檔
const rules = require(`${SIEGE}/assets/resources/data/lord-brain.v1.json`);
if (env.BOLD_AGG !== undefined) rules.pace.boldAggression = Number(env.BOLD_AGG); // 丙″：好戰門檻
if (env.AGG !== undefined) { const pj = require(`${SIEGE}/assets/resources/data/world-stage/lord-personality.json`); for (const k of Object.keys(pj.nations)) pj.nations[k].personality = { ...(pj.nations[k].personality ?? {}), aggression: Number(env.AGG) }; } // 丙‴：來攻意願（個性 aggression，整體）
if (env.MAXORD !== undefined) rules.maxOrders = Number(env.MAXORD); // 診斷用
if (env.LOSER_REST !== undefined) rules.war.loserRestSeasons = Number(env.LOSER_REST); // 補充敏感度（丙′）
if (ARM === 'bing') { rules.pace.minSeasons = Number(env.MINSEASONS ?? 2); rules.pace.boldMinSeasons = Number(env.MINSEASONS ?? 2); }

const seeded = (sd: number): (() => number) => { let a = sd >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const origErr = console.error; console.error = () => {}; console.warn = () => {};

const { GameSession, InMemoryRosterStore } = require(`${SIEGE}/assets/scripts/core/managers/GameSession`);
const { setWorldTableOnForTest } = require(`${SIEGE}/assets/scripts/core/world/CityStartOwners`);
const { yearEndDefenseTierFor, DEFAULT_YEAR_END_DEFENSE } = require(`${SIEGE}/assets/scripts/core/systems/YearEndDefense`);
const { playerSeatForOrigin } = require(`${SIEGE}/assets/scripts/core/systems/HallMapPlayerSeat`);
const { PLAYER_LORD_ID } = require(`${SIEGE}/assets/scripts/shared/lords/WorldState`);
const { seasonYearOf } = require(`${SIEGE}/assets/scripts/shared/lords/PlayerWarPace`);

async function runOne(origin: string, seed: number): Promise<any> {
    setWorldTableOnForTest(true);
    const rng = seeded(seed);
    const s: any = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' }]));
    s.setAutoSave(false);
    s.setRandomSource(rng);
    s.setPlayerOriginId(origin);
    const sieges: any[] = [];
    const sorties: any[] = [];
    const seenWar = new Set<string>();
    let guaranteed = false;
    const forced: Record<string, string> = {};
    for (let season = 0; season < SEASONS; season++) {
        // 玩家出征（偶爾）：每季以 SORTIE_P 出征一次，打一座鄰國城（真 _captureCity 路徑）
        if (BEHAV === 'sortie' && rng() < SORTIE_P) {
            const nations = (s._rivals?.nations ?? []).filter((n: any) => !n.fallen && n.id !== PLAYER_LORD_ID);
            if (nations.length) {
                const pick = nations[Math.floor(rng() * nations.length)];
                const won = rng() < SORTIE_WIN;
                if (won) s._captureCity(pick.id, { territoryGained: true });
                sorties.push({ season, target: pick.id, won });
            }
        }
        // 守城：每個待守的天下守城戰，用該年檔位與敵將的代打勝率擲骰（守城戰結算＝真 recordLordWorldDefense）
        for (let guard = 0; guard < 4; guard++) {
            const p = s.pendingLordDefense();
            if (!p) break;
            const year = seasonYearOf(season);
            const tier = forced[p.warId] ?? yearEndDefenseTierFor(year, DEFAULT_YEAR_END_DEFENSE).encounterId;
            const war = s.peekLordWorldWar(p.warId);
            const row = WIN[tier] ?? {};
            const pw = row[p.generalId] ?? row['*'] ?? 0.5;
            const won = rng() < pw;
            const attackerLoss = war ? Math.round((war.attackerTroops ?? 0) * 0.3) : 0;
            s.recordLordWorldDefense(p.warId, won, attackerLoss, 0, true);
            sieges.push({ season, year, tier, lord: p.nationId, general: p.generalId, won, warId: p.warId });
        }
        if (ARM === 'jia' && !guaranteed && season === 11) {
            // 甲：第 2 年秋（季 6）到第 3 年底（季 11）若沒被圍，強制一次弱攻（defense-tier-1）
            const hit = (s._worldSave.worldWars ?? []).some((w: any) => w.attackerId !== PLAYER_LORD_ID && w.defenderId === PLAYER_LORD_ID && w.startSeason >= 6 && w.startSeason <= 11);
            if (!hit) {
                const save = s._worldSave;
                const cities = s._worldSave.worldCities ?? {};
                const playerCity = Object.keys(cities).find((id) => cities[id].ownerId === PLAYER_LORD_ID);
                // 攻方：與玩家城相鄰的敵國君主（沒有就取第一個存活敵國）
                const mapRoads: any[] = require(`${SIEGE}/assets/resources/data/world-geo.v1.json`).roads;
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
        if (env.DIAG) {
            const { playerWarOpen } = require(`${SIEGE}/assets/scripts/shared/lords/PlayerWarPace`);
            const L = s._rivals.nations.map((n: any) => `${n.id}:rel${n.relation}:tr${n.troops}:open${playerWarOpen({ lordId: n.id, season, relation: n.relation, allied: !!n.allied, wars: s._worldSave.worldWars ?? [] }) ? 1 : 0}`).join(' ');
            const pc = Object.entries(s._worldSave.worldCities ?? {}).filter(([, c]: any) => c.ownerId === PLAYER_LORD_ID).map(([id, c]: any) => `${id}:g${c.garrison}`).join(',');
            process.stderr.write(`DIAG s${season} player[${pc}] ${L}\n`);
        }
        await s.advanceSeason();
    }
    const wars = (s._worldSave.worldWars ?? []).filter((w: any) => w.attackerId !== PLAYER_LORD_ID && w.defenderId === PLAYER_LORD_ID);
    const starts = wars.map((w: any) => ({ season: w.startSeason, lord: w.attackerId, outcome: w.outcome ?? 'active' }));
    setWorldTableOnForTest(null);
    return { arm: ARM, behav: BEHAV, origin, seat: s.playerHallMapSeat, seed, sieges, sorties, wars: starts };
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
