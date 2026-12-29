/**
 * 情境：siege（諸侯圍玩家城）× 公開預設（不開任何開關，worldTableOn 開）。
 * 全程走 GameSession 換季；宣戰、結算都是遊戲自己做（守城入口：pendingLordDefense／recordLordWorldDefense）。
 * 只直接寫 session 內部欄位：諸侯邦交 −30、兵糧、worldLordPlans 休整清掉、worldPacts 盟約（聯手用）、玩家城守軍與補城。
 * 每場圍城結束驗：無例外、無 NaN／負兵、起始城仍屬玩家、createSnapshot→validate→applySnapshot 後城表與戰事一致。
 * 注意：讀檔端（applySnapshot 的新 session）不呼叫 setRivals。
 * 結束碼：全部達標（≥5 場結束，三項各 ≥1，無檢查不過）為 0，否則 1。
 */
import { GameSession, InMemoryRosterStore } from '../../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService, validatePlayerSaveSnapshot } from '../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { createRivalWorld } from '../../../assets/scripts/core/systems/RivalNations';
import { previewSearch, setPreviewUrlSwitches } from '../../../assets/scripts/core/systems/PreviewUrl';
import { homeCityId, playerCityIds, worldTableOn } from '../../../assets/scripts/core/world/CityStartOwners';
import { PLAYER_LORD_ID } from '../../../assets/scripts/shared/lords/WorldState';
import worldGeo from '../../../assets/resources/data/world-geo.v1.json';
import type { GeneralConfig } from '../../../assets/scripts/core/models/GeneralUnit';

interface WarLike {
    warId: string; attackerId: string; defenderId: string; cityId: string; startSeason: number;
    attackerTroops: number; outcome?: string; endSeason?: number;
    allies: { lordId: string; side: string; troops: number }[]; rounds: unknown[];
}
interface PactLike { a: string; b: string; relation: number; alliedUntil: number; truceUntil: number; grudgeA: number; grudgeB: number }
interface CityLike { ownerId: string; garrison: number }
interface SaveLike {
    worldCities: Record<string, CityLike>; worldWars: WarLike[]; worldPacts: PactLike[];
    worldLordPlans: Record<string, Record<string, unknown>>;
}
interface SiegeInfo { idx: number; decision: 'defend-win' | 'ignore' | 'defend-lose'; ally: boolean; homeHit: boolean; ended: boolean; lostUndefended: boolean; homeKept: boolean; outcome?: string }
const DECISION_LABEL: Record<SiegeInfo['decision'], string> = { 'defend-win': '應戰勝', ignore: '不應戰', 'defend-lose': '應戰敗' };
/** 與某城相鄰、又不是玩家的諸侯（道路相連） */
function roadOwnerOf(cityId: string, sv: SaveLike): string | null {
    for (const r of worldGeo.roads) {
        const other = r.from === cityId ? r.to : r.to === cityId ? r.from : null;
        const o = other ? sv.worldCities[other]?.ownerId : undefined;
        if (o && o !== PLAYER_LORD_ID) return o;
    }
    return null;
}

const failures: string[] = [];
const log = (msg: string): void => console.log(msg);
function check(ok: boolean, msg: string): void {
    if (!ok) { failures.push(msg); log(`  [不通過] ${msg}`); }
}

/** 同 vacatePosts.ts 的 person() */
function person(id: string, over: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, generalFame: 0, generalRank: 0, ...over,
    } as unknown as GeneralConfig;
}

/** 可重現的亂數（mulberry32） */
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 只建 session，不呼叫 setRivals（讀檔端不可先呼叫） */
function makeSession(adapter: MemoryStorageAdapter, roster: GeneralConfig[]): GameSession {
    const s = new GameSession(5);
    s.setRosterStore(new InMemoryRosterStore(roster));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    s.setRandomSource(rng(20261229));
    return s;
}

function seasonOf(s: GameSession): number {
    return (s as unknown as { _clock: { state: { totalSeasonsElapsed: number } } })._clock.state.totalSeasonsElapsed;
}

function saveOf(s: GameSession): SaveLike {
    return (s as unknown as { _worldSave: SaveLike })._worldSave;
}

function setPact(sv: SaveLike, a: string, b: string, patch: Partial<PactLike>): void {
    sv.worldPacts = sv.worldPacts ?? [];
    let p = sv.worldPacts.find((q) => (q.a === a && q.b === b) || (q.a === b && q.b === a));
    if (!p) { p = { a, b, relation: 0, alliedUntil: 0, truceUntil: 0, grudgeA: 0, grudgeB: 0 }; sv.worldPacts.push(p); }
    Object.assign(p, patch);
}

const sieges = new Map<string, SiegeInfo>();
let siegeCount = 0;
/** 第一次看到的戰事登記；決定 應戰（勝）／不應戰／應戰（敗）輪流，好湊齊兩種 */
function registerSiege(w: WarLike): SiegeInfo {
    const old = sieges.get(w.warId);
    if (old) return old;
    const idx = siegeCount++;
    const decision: SiegeInfo['decision'] = idx % 3 === 0 ? 'defend-win' : idx % 3 === 1 ? 'ignore' : 'defend-lose';
    const info: SiegeInfo = { idx, decision, ally: false, homeHit: false, ended: false, lostUndefended: false, homeKept: false };
    sieges.set(w.warId, info);
    return info;
}

/** 換季前的條件湊齊（只寫內部欄位，宣戰與結算仍是遊戲做） */
async function prep(s: GameSession): Promise<void> {
    const seat = s.playerHallMapSeat;
    const sv = saveOf(s);
    if (!sv?.worldCities || Object.keys(sv.worldCities).length === 0) return;
    const activeOn = (cityId: string): boolean => (sv.worldWars ?? []).some((w) => w.cityId === cityId && w.outcome === undefined);
    // 玩家補城：表上屬玩家的城（含起始城）若被奪走且沒有進行中的仗，補回玩家並給守軍
    let restored = 0;
    const home = homeCityId(seat);
    // 已登記 ≥3 場且起始城還沒被圍過：非起始的玩家城（沒有進行中戰事的）改給接壤諸侯，讓起始城成為唯一目標
    const isolate = siegeCount >= 3 && ![...sieges.values()].some((x) => x.homeHit);
    for (const id of playerCityIds(seat)) {
        const c = sv.worldCities[id];
        if (!c) continue;
        if (isolate && id !== home) {
            const lord = c.ownerId === PLAYER_LORD_ID && !activeOn(id) ? roadOwnerOf(id, sv) : null;
            if (lord) { c.ownerId = lord; log(`  隔離：${id} 改給接壤諸侯 ${lord}`); }
            continue;
        }
        if (c.ownerId !== PLAYER_LORD_ID && !activeOn(id)) { c.ownerId = PLAYER_LORD_ID; restored++; }
        if (c.ownerId === PLAYER_LORD_ID) c.garrison = Math.max(c.garrison, 300);
    }
    if (restored > 0) log(`  補城 ${restored} 座`);
    // 諸侯休整清掉（worldLordPlans）
    for (const [id, plan] of Object.entries(sv.worldLordPlans ?? {})) sv.worldLordPlans[id] = { ...plan, restUntil: 0, lastWarSeason: -1, fatigue: 0 };
    // 聯手：諸侯兩兩結盟（不含玩家），每季續期
    const ids = s.rivals.nations.filter((n) => !n.fallen && n.id !== PLAYER_LORD_ID).map((n) => n.id);
    const season = seasonOf(s);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) setPact(sv, ids[i], ids[j], { alliedUntil: season + 3 });
    // 邦交 −30、兵 ≥3000、糧金 ≥8000
    const nations = s.rivals.nations.map((n) => (n.fallen ? n : {
        ...n, relation: -30, troops: Math.max(n.troops, 3000),
        resources: { ...(n.resources ?? {}), food: Math.max(n.resources?.food ?? 0, 8000), gold: Math.max(n.resources?.gold ?? 0, 8000) } as typeof n.resources,
    }));
    await s.setRivals({ nations });
}

/** 玩家守城：只在 pendingLordDefense 給的戰事上決定；ignore 就不呼叫（讓它自己到期） */
function decideDefense(s: GameSession): void {
    const skipped = new Set<string>();
    for (let guard = 0; guard < 10; guard++) {
        const p = s.pendingLordDefense(skipped);
        if (!p) break;
        const w = (saveOf(s).worldWars ?? []).find((x) => x.warId === p.warId);
        if (!w) break;
        const info = registerSiege(w);
        if (info.decision === 'ignore') { skipped.add(p.warId); continue; }
        const won = info.decision === 'defend-win';
        const attackerLoss = Math.floor(w.attackerTroops * 0.3);
        // keepCity=true：與遊戲守城結算（_settleLordDefense）同樣的參數
        const evs = s.recordLordWorldDefense(p.warId, won, attackerLoss, 100, true);
        check(evs.length > 0, `應戰 ${p.warId} 結算沒有事件`);
        skipped.add(p.warId);
    }
}

async function observe(s: GameSession, home: string): Promise<void> {
    for (const w of saveOf(s).worldWars ?? []) {
        if (w.defenderId !== PLAYER_LORD_ID) continue;
        const info = registerSiege(w);
        if (w.allies.some((a) => a.side === 'attacker' && a.lordId !== w.attackerId)) info.ally = true;
        if (w.cityId === home) info.homeHit = true;
        if (w.outcome !== undefined && !info.ended) {
            info.ended = true;
            info.outcome = w.outcome;
            await endChecks(s, w, info, home);
            if (saveOf(s).worldCities[home]?.ownerId === PLAYER_LORD_ID) info.homeKept = true;
            if (w.cityId === home) log(`  起始城 ${w.warId}：決定=${DECISION_LABEL[info.decision]}，outcome=${w.outcome}，起始城仍屬玩家=${info.homeKept}`);
        }
    }
}

/** 每場結束驗：無 NaN／負兵、起始城、存讀後城表與戰事一致 */
async function endChecks(s: GameSession, w: WarLike, info: SiegeInfo, home: string): Promise<void> {
    const tag = `${w.warId}(${w.cityId})`;
    try {
        const sv = saveOf(s);
        const nums: number[] = [];
        for (const n of s.rivals.nations) nums.push(n.troops, n.resources?.food ?? 0, n.resources?.gold ?? 0);
        for (const c of Object.values(sv.worldCities)) nums.push(c.garrison);
        for (const x of sv.worldWars) nums.push(x.attackerTroops, ...x.allies.map((a) => a.troops));
        check(nums.every((x) => Number.isFinite(x) && x >= 0), `${tag} 出現 NaN 或負兵`);
        check(sv.worldCities[home]?.ownerId === PLAYER_LORD_ID, `${tag} 起始城 ${home} 不屬玩家（現為 ${sv.worldCities[home]?.ownerId}）`);
        if (w.outcome === 'captured' && info.decision === 'ignore') info.lostUndefended = true;
        const snap = validatePlayerSaveSnapshot(s.createSnapshot());
        const b = makeSession(new MemoryStorageAdapter(), []);
        await b.applySnapshot(snap);
        const pick = (cities: Record<string, CityLike>, wars: readonly WarLike[]): string => JSON.stringify({
            c: Object.keys(cities).sort().map((k) => [k, cities[k].ownerId, cities[k].garrison]),
            w: wars.map((x) => [x.warId, x.outcome ?? null, x.attackerTroops, x.cityId, x.endSeason ?? null]),
        });
        const a = pick(sv.worldCities, sv.worldWars ?? []);
        const c = pick(saveOf(b)?.worldCities ?? {}, (b.peekLordWorldWars() as unknown as WarLike[]));
        check(a === c, `${tag} 存讀後城表或戰事不一致`);
    } catch (e) {
        check(false, `${tag} 例外：${e instanceof Error ? e.message : String(e)}`);
    }
}

async function main(): Promise<void> {
    // 第二輪：SIEGE_PREVIEW=1 只開預覽網址旗標 ?rivalGrowth=1，其餘同公開預設
    if (process.env.SIEGE_PREVIEW === '1') {
        setPreviewUrlSwitches(true);
        (globalThis as { location?: { search: string } }).location = { search: '?rivalGrowth=1' };
    }
    const mode = process.env.SIEGE_PREVIEW === '1' ? '只開 rivalGrowth（?rivalGrowth=1）' : '公開預設（不開任何開關）';
    log(`模式：${mode}（worldTableOn=${worldTableOn()}，預覽網址=${JSON.stringify(previewSearch())}）`);
    if (!worldTableOn()) { log('worldTableOn 未開，停'); process.exit(1); }
    const roster = [person('zhao', { faction: 'player' })];
    const adapter = new MemoryStorageAdapter();
    const s = makeSession(adapter, roster);
    await s.setRivals(createRivalWorld());
    const home = homeCityId(s.playerHallMapSeat);
    log(`起始城 ${home}，玩家城 ${playerCityIds(s.playerHallMapSeat).join(',')}`);

    const MAX_SEASONS = 60;
    let season = 0;
    for (; season < MAX_SEASONS; season++) {
        await prep(s);
        try {
            await s.advanceSeason();
        } catch (e) {
            check(false, `第 ${season} 季換季例外：${e instanceof Error ? e.message : String(e)}`);
            break;
        }
        decideDefense(s);
        await observe(s, home);
        const ended = [...sieges.values()].filter((x) => x.ended).length;
        const goals = countGoals(home);
        if (ended >= 5 && goals.nowrong >= 1 && goals.ally >= 1 && goals.homeKept >= 1) break;
    }
    const g = countGoals(home);
    log('');
    log(`換季 ${season + 1} 次；對玩家圍城 ${sieges.size} 場，已結束 ${[...sieges.values()].filter((x) => x.ended).length} 場`);
    log(`不應戰丟城=${g.nowrong}，聯手圍城=${g.ally}，起始城不可丟=${g.homeKept}`);
    if (failures.length === 0) log('檢查：全部通過');
    const ok = failures.length === 0 && [...sieges.values()].filter((x) => x.ended).length >= 5 && g.nowrong >= 1 && g.ally >= 1 && g.homeKept >= 1;
    log(`結果：${ok ? '達標' : '未達標'}（檢查不過 ${failures.length} 項）`);
    process.exit(ok ? 0 : 1);
}

function countGoals(home: string): { nowrong: number; ally: number; homeKept: number } {
    let nowrong = 0; let ally = 0; let homeKept = 0;
    for (const info of sieges.values()) {
        if (info.lostUndefended) nowrong++;
        if (info.ally) ally++;
        if (info.homeHit && info.ended && info.homeKept) homeKept++;
    }
    void home;
    return { nowrong, ally, homeKept };
}

main().catch((e) => {
    log(`例外：${e instanceof Error ? e.stack : String(e)}`);
    process.exit(1);
});
