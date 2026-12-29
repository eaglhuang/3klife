/* eslint-disable */
/**
 * siege5 — 「會攻城的玩家」十年局（40 季）。公開預設：不開任何開關（worldTableOn 資料預設開、siegeCityFall 預設開）。
 * 換季：GameSession.advanceSeason。出征：CampaignModel.sortie（出征頁同一支）。
 * 守城：換季後問 pendingLordDefense（大廳 _askLordDefense 同一入口）；
 *   迎戰 → recordBattle(…, { lordWar }) 走 _settleLordDefense；先不理 → 加入 skipped，由遊戲自己丟城／收兵。
 * 代打：迎戰的戰場不跑實際戰鬥畫面，勝負用 rand 擲（50%），敵方折損固定 0.3。
 * 環境變數：ERA_SEED、ERA_SEASONS（預設 40）、ERA_FIGHT_P（迎戰機率，預設 0.7）、ERA_OUT_DIR（預設 /home/user/acc/siege5）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../../assets/scripts/core/managers/GameSession';
import { sortie } from '../../../assets/scripts/ui/coreux/CampaignModel';
import { campaignSortiesLeft } from '../../../assets/scripts/core/systems/RivalCampaignQuota';
import { worldTableView, homeCityId, playerCityIds, setSavedWorldCities } from '../../../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities } from '../../../assets/scripts/core/world/WorldLordSeason';
import { LegacyService } from '../../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService, validatePlayerSaveSnapshot } from '../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../assets/scripts/core/storage/MemoryStorageAdapter';

const ROOT = path.join(__dirname, '..', '..', '..');
const readJson = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const geo = readJson('assets/resources/data/world-geo.v1.json');
const defTune = readJson('assets/resources/data/defense-battle.json');
const SEED = Number(process.env.ERA_SEED || 1);
const SEASONS = Number(process.env.ERA_SEASONS || 40);
const FIGHT_P = Number(process.env.ERA_FIGHT_P || 0.7);
const DEF = process.env.ERA_DEF || 'mix'; // mix｜ignore（一律不理）｜lose（一律迎戰且輸）
const ONLYHOME = process.env.ERA_ONLYHOME === '1'; // 佈置（非公開流程）：開局後直接把玩家城表改成只剩主城
const SORTIE = process.env.ERA_SORTIE || 'on'; // on｜off｜alt（奇數季出征、偶數季不出）
const STOP_AT = Number(process.env.ERA_STOP_AT || 0); // >0：玩家城數達此值就不再出征；低於此值再出征
const OUT_DIR = process.env.ERA_OUT_DIR || '/home/user/acc/siege5';
const TAG = `${process.env.ERA_TAG || ''}seed${SEED}-${SEASONS}s`;
const SAVE_AT = Math.floor(SEASONS / 2);

/** 與某城相鄰、又不是玩家的諸侯（道路相連）；佈置用 */
function roadOwnerOf(cityId: string, sv: any): string | null {
    for (const r of geo.roads) {
        const other = r.from === cityId ? r.to : r.to === cityId ? r.from : null;
        const o = other ? sv.worldCities?.[other]?.ownerId : undefined;
        if (o && o !== 'player') return o;
    }
    return null;
}

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function makeSession(adapter: MemoryStorageAdapter, roster: any[], seed: number): GameSession {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore(roster as never));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    s.setRandomSource(rng(seed));
    return s;
}

async function main(): Promise<void> {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const lines: string[] = [];
    const say = (s: string) => { lines.push(s); };
    const generals = readJson('assets/resources/data/generals.json');
    const list: any[] = Array.isArray(generals) ? generals : Object.values(generals);
    const roster = list.filter((g) => g && g.id && typeof g.str === 'number').slice(0, 3).map((g) => ({ ...g, faction: 'player' }));
    const rosterIds = roster.map((g) => g.id);

    const rand = rng(SEED);
    const session = makeSession(new MemoryStorageAdapter(), roster, SEED);
    const s = session as any;
    const seat = () => session.playerHallMapSeat;
    const home = homeCityId(seat());
    const fallenOf = (g: GameSession) => new Set(g.rivals.nations.filter((n) => n.fallen).map((n) => n.id));
    const owners = (g: GameSession = session): Record<string, string> => worldTableView(g.playerHallMapSeat, fallenOf(g))?.cityOwner ?? {};
    const playerCount = (o: Record<string, string>) => Object.values(o).filter((x) => x === 'player').length;
    const lordCounts = (o: Record<string, string>) => {
        const m: Record<string, number> = {};
        for (const v of Object.values(o)) if (v !== 'player') m[v] = (m[v] ?? 0) + 1;
        return m;
    };
    const label = (o: Record<string, string>) => `玩家城${playerCount(o)} 諸侯 ${Object.entries(lordCounts(o)).map(([k, n]) => `${k}:${n}`).join(' ')}`;

    // 指標
    const m = {
        sieges: 0, sortieAttacks: 0, sortieWins: 0, sortieLosses: 0,
        fights: 0, fightWins: 0, fightLosses: 0, fightNoEffect: 0, ignores: 0,
        lostCount: 0, retakeCount: 0, minPlayerCities: 99, onlyHomeEver: false, onlyOneEver: false,
        capturedWars: 0, defendedWars: 0, homeSieges: 0, homeCaptured: 0,
    };
    const errors: string[] = [];
    const seenWars = new Set<string>();
    const lostNow = new Set<string>();
    const events: string[] = [];
    let prev = owners();
    let stopped = '';
    let sortiesLastSeason = 0;

    const track = (o: Record<string, string>, tag: string) => {
        for (const id of Object.keys(prev)) {
            const was = prev[id], now = o[id];
            if (was === 'player' && now !== 'player') { m.lostCount++; lostNow.add(id); events.push(`${tag} 丟城 ${id} → ${now}`); }
            else if (was !== 'player' && now === 'player' && lostNow.has(id)) { m.retakeCount++; lostNow.delete(id); events.push(`${tag} 奪回 ${id}`); }
        }
        prev = o;
        const pc = playerCount(o);
        m.minPlayerCities = Math.min(m.minPlayerCities, pc);
        if (pc === 1 && o[home] === 'player') m.onlyHomeEver = true;
        if (pc === 1) m.onlyOneEver = true;
    };
    const outcomeSeen = new Set<string>();
    const scanSieges = () => {
        for (const w of session.peekLordWorldWars()) {
            if (w.defenderId !== 'player') continue;
            if (!seenWars.has(w.warId)) { seenWars.add(w.warId); m.sieges++; if (w.cityId === home) m.homeSieges++; }
            if (w.outcome !== undefined && !outcomeSeen.has(w.warId)) {
                outcomeSeen.add(w.warId);
                if (w.outcome === 'captured') { m.capturedWars++; if (w.cityId === home) m.homeCaptured++; } else m.defendedWars++;
            }
        }
    };
    const pickTarget = (): string | null => {
        const cities = owners();
        const mine = (id: string) => cities[id] === 'player';
        const cnt = lordCounts(cities);
        const hits = Object.keys(cities).filter((id) => cities[id] && cities[id] !== 'player'
            && geo.roads.some((r: any) => (r.from === id && mine(r.to)) || (r.to === id && mine(r.from))));
        hits.sort((a, b) => (cnt[cities[a]] ?? 0) - (cnt[cities[b]] ?? 0));
        return hits.length ? cities[hits[0]] : null;
    };

    // 守城：換季後、出征前（大廳順序）
    // 每場戰事只決定一次（迎戰或不理）；不理的戰事之後每季都排除，讓它一直到 maxWarSeasons 期滿由遊戲結算
    const decided = new Map<string, 'fight' | 'ignore' | 'lose'>();
    const persistSkip = new Set<string>();
    const defend = async (season: number): Promise<void> => {
        const skipped = new Set<string>(persistSkip);
        for (let g = 0; g < 10; g++) {
            const p = session.pendingLordDefense(skipped);
            if (!p) break;
            skipped.add(p.warId);
            let d = decided.get(p.warId);
            if (!d) {
                d = DEF === 'ignore' ? 'ignore' : DEF === 'lose' ? 'lose' : (rand() < FIGHT_P ? 'fight' : 'ignore');
                decided.set(p.warId, d);
            }
            if (d === 'ignore') {
                persistSkip.add(p.warId);
                m.ignores++;
                events.push(`季${season} 先不理 ${p.warId}（${p.nationName}，城 ${p.cityId}）`);
                track(owners(), `季${season} 守城`);
                continue;
            }
            {
                const won = d === 'fight' ? rand() < 0.5 : false;
                const w = session.peekLordWorldWar(p.warId);
                const before = owners();
                await session.recordBattle(rosterIds, won ? 'player-win' : 'enemy-win', {
                    lordWar: { warId: p.warId, enemyLossRatio: 0.3, foodLossRatio: defTune.lordWarFoodLossRatio, foodLossMax: defTune.lordWarFoodLossMax },
                } as never);
                m.fights++; won ? m.fightWins++ : m.fightLosses++;
                const after = owners();
                if (JSON.stringify(before) === JSON.stringify(after) && !session.peekLordWorldWar(p.warId)?.outcome) m.fightNoEffect++;
                events.push(`季${season} 迎戰 ${p.warId}（${p.nationName}，城 ${w?.cityId}）${won ? '勝' : '敗'}`);
            }
            track(owners(), `季${season} 守城`);
        }
    };

    // 出征：同出征頁 sortie；每季用到沒次數或沒目標為止
    const attackPhase = async (season: number): Promise<number> => {
        let n = 0;
        for (let g = 0; g < 8; g++) {
            if (campaignSortiesLeft(session.rivals, season) <= 0) break;
            if (STOP_AT > 0 && playerCount(owners()) >= STOP_AT) break; // 攻到門檻就停手，掉到門檻以下才再出征
            const target = pickTarget();
            if (!target) break;
            const res = await sortie({
                world: () => session.rivals,
                setWorld: (w) => session.setRivals(w),
                squad: () => session.rivalBattleSquadWithIds(),
                gold: () => 0,
                grantGold: () => undefined,
                random: rand,
                sortiesLeft: () => campaignSortiesLeft(session.rivals, season),
                season: () => session.gameTime.totalSeasonsElapsed,
                recordBattle: (squad, id, battle) => { session.recordRivalCampaign(squad, id, battle); },
                recordWar: () => undefined,
                lostCities: () => [],
            } as never, target);
            if (!res) break;
            n++; m.sortieAttacks++; res.win ? m.sortieWins++ : m.sortieLosses++;
            track(owners(), `季${season} 出征`);
        }
        return n;
    };

    const saveLoad = async (season: number): Promise<any> => {
        const out: any = { season, ok: false };
        try {
            const snap = validatePlayerSaveSnapshot(session.createSnapshot());
            const b = makeSession(new MemoryStorageAdapter(), roster, SEED);
            await b.applySnapshot(snap);
            const same = JSON.stringify(owners(b)) === JSON.stringify(owners());
            const wars = (g: GameSession) => JSON.stringify(g.peekLordWorldWars().map((w) => [w.warId, w.outcome ?? null]));
            out.cityOwnerSame = same;
            out.warsSame = wars(b) === wars(session);
            await b.advanceSeason(Date.now());
            out.advancedAfterLoad = true;
            out.ok = same && out.warsSame;
        } catch (e: any) {
            errors.push(`季${season} 存讀 ${e?.name ?? ''} ${e?.message ?? e}`);
            out.err = String(e?.message ?? e);
        }
        return out;
    };

    // 佈置：開局後把玩家城表改成只剩主城（非公開流程；非主城改給接壤諸侯）
    let staged = 0;
    if (ONLYHOME) {
        const sv = (session as any)._worldSave;
        // 開局前城表還沒寫進存檔（_worldSave.worldCities 為空）：照開局歸屬補一份（同 backfillWorldCities）
        if (!sv.worldCities) sv.worldCities = backfillWorldCities(seat(), session.rivals.nations);
        for (const id of playerCityIds(seat())) {
            if (id === home) continue;
            const c = sv.worldCities?.[id];
            if (!c || c.ownerId !== 'player') continue;
            const lord = roadOwnerOf(id, sv);
            if (lord) { c.ownerId = lord; staged++; events.push(`佈置 ${id} 改給 ${lord}`); }
        }
        setSavedWorldCities(sv.worldCities);
        prev = owners();
        m.minPlayerCities = playerCount(prev);
        if (playerCount(prev) === 1) m.onlyHomeEver = true;
    }
    say(`${TAG} seed=${SEED} onlyhome=${ONLYHOME} staged=${staged} sortie=${SORTIE}`);
    say(`${TAG} seed=${SEED} seat=${seat()} home=${home} 起始 ${label(owners())} 出征上限/季=${campaignSortiesLeft(session.rivals, session.gameTime.totalSeasonsElapsed)}`);
    const seasonRows: any[] = [];
    let saveRes: any = null;
    let seasonsDone = 0;
    for (let i = 0; i < SEASONS; i++) {
        try { await session.advanceSeason(Date.now()); }
        catch (e: any) { errors.push(`換季 ${e?.name ?? ''} ${e?.message ?? e}`); stopped = '換季丟錯，停'; break; }
        const season = session.gameTime.totalSeasonsElapsed;
        seasonsDone++;
        track(owners(), `季${season} 換季`);
        scanSieges();
        try { await defend(season); } catch (e: any) { errors.push(`季${season} 守城 ${e?.name ?? ''} ${e?.message ?? e}`); }
        const doAttack = SORTIE === 'off' ? false : SORTIE === 'alt' ? season % 2 === 1 : true;
        try { sortiesLastSeason = doAttack ? await attackPhase(season) : 0; } catch (e: any) { errors.push(`季${season} 出征 ${e?.name ?? ''} ${e?.message ?? e}`); sortiesLastSeason = 0; }
        scanSieges();
        const o = owners();
        seasonRows.push({ season, year: session.gameTime.currentYear, player: playerCount(o), lords: lordCounts(o), sorties: sortiesLastSeason, pendingDefense: !!session.pendingLordDefense(persistSkip) });
        say(`季${season} 年${session.gameTime.currentYear} ${label(o)} 出征${sortiesLastSeason}`);
        if (i === SAVE_AT) { saveRes = await saveLoad(season); say(`  存讀 ${JSON.stringify(saveRes)}`); }
        if (playerCount(o) === 0) { stopped = '玩家無城，停'; break; }
    }
    if (!stopped) stopped = `跑完 ${seasonsDone} 季`;

    // 收尾：有無卡住
    const unhandled = session.pendingLordDefense(new Set([...persistSkip]));
    const openWars = session.peekLordWorldWars().filter((w) => w.defenderId === 'player' && w.outcome === undefined).length;
    let canSortieEnd = false;
    try { canSortieEnd = campaignSortiesLeft(session.rivals, session.gameTime.totalSeasonsElapsed) > 0 && pickTarget() !== null; } catch (e: any) { errors.push(`收尾 ${e?.message ?? e}`); }
    scanSieges();
    if (m.minPlayerCities === 99) m.minPlayerCities = 0;
    const endO = owners();
    say(`結束 ${stopped}；終局 ${label(endO)}；待處理守城=${unhandled ? unhandled.warId : '無'}；未結束的玩家戰事=${openWars}；可再出征=${canSortieEnd}`);
    say(`指標 ${JSON.stringify(m)}`);
    say(`事件：\n  ${events.join('\n  ')}`);

    const result = {
        seed: SEED, seasonsRequested: SEASONS, seasonsDone, stopped,
        metrics: m,
        endCities: playerCount(endO), endHomeOnly: playerCount(endO) === 1 && endO[home] === 'player',
        pendingDefenseAtEnd: unhandled?.warId ?? null, openPlayerWarsAtEnd: openWars,
        canSortieAtEnd: canSortieEnd, sortiesLastSeason,
        saveLoad: saveRes, errors, seasons: seasonRows,
    };
    fs.writeFileSync(path.join(OUT_DIR, `${TAG}.json`), JSON.stringify(result, null, 2) + '\n');
    fs.writeFileSync(path.join(OUT_DIR, `${TAG}.log`), lines.join('\n') + '\n');
    process.stdout.write(lines.join('\n') + '\n');
    process.stdout.write(`寫出 ${path.join(OUT_DIR, TAG)}.json／.log\n`);
}

main().then(() => process.exit(0), (e) => { process.stdout.write('FAIL ' + (e?.stack ?? e) + '\n'); process.exit(1); });
