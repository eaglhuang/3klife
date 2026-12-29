// @spec-source → 諸侯決策層規格＋存檔格式定稿 §五（舊存檔怎麼補）
/**
 * WorldLordSeason — 把存檔裡的勢力和天下資料接上諸侯決策層，走一季（純函式）。
 * 只在大地圖總開關打開時由 GameSession 呼叫。基本經營收入照舊由 RivalNations 算，這裡不重算。
 * 諸侯打玩家：交情與結盟取自勢力表，節奏規則見 PlayerWarPace。還沒接：事件演出。
 * Unity 對照：一個無狀態的 SeasonSystem。
 */
import { allianceWarView, turnAgainstHegemon, antiHegemonPlan, applyAntiHegemon, ERA_RESCUE_TUNING } from '../systems/EraRescue';
import { hegemonRules, type RivalSurge } from '../systems/RivalGrowth';
import rulesJson from '../../../resources/data/lord-brain.v1.json';
import personalityJson from '../../../resources/data/world-stage/lord-personality.json';
import rostersJson from '../../../resources/data/rival-rosters.json';
import geo from '../../../resources/data/world-geo.v1.json';
import { buildLordSituation } from '../../shared/lords/LordOptions';
import { lordHash } from '../../shared/lords/LordStamp';
import { decideLordOrders } from '../../shared/lords/RuleBrain';
import { planLordSeason, resolvePlayerAttack, resolvePlayerDefense, runLordSeason, type LordWorldEvent } from '../../shared/lords/WorldRules';
import { citiesOf, PLAYER_LORD_ID, type LordRules, type WorldLord, type WorldState } from '../../shared/lords/WorldState';
import type { WorldCity, WorldRuler, WorldWar } from '../../shared/lords/WorldTruth';
import type { NationState, RivalWorld } from '../systems/RivalNations';
import { allCityIds, buildWorldTableView } from './CityStartOwners';
import { normalizeWorldSaveFields, type WorldSaveFields } from './WorldTruthSave';
import { clampResource } from '../systems/ResourceCap';

const RULES = rulesJson as unknown as LordRules;
const MAP = { roads: geo.roads };
const PROFILES = personalityJson.nations as unknown as Record<string, { personality?: Record<string, number>; warAnyway?: boolean }>;
const ROSTERS = rostersJson.nations as unknown as Record<string, { generals: readonly string[] }>;
/** 舊存檔第一次補守軍：總兵的十分之六平均分到各城（平衡數值，待企劃或使用者定） */
const BACKFILL_GARRISON_TENTHS = 6;

export const officerIdsOf = (n: NationState): readonly string[] => n.officerRoster?.officers.map((o) => o.generalId) ?? ROSTERS[n.id]?.generals ?? [];

/** 沒有 worldCities 的存檔：照開局表發城，守軍從各家總兵分出（總兵不變） */
export function backfillWorldCities(seat: string, nations: readonly NationState[]): Record<string, WorldCity> {
    const fallen = new Set(nations.filter((n) => n.fallen).map((n) => n.id));
    const view = buildWorldTableView(seat, fallen);
    const troops = new Map(nations.map((n) => [n.id as string, n.troops]));
    const out: Record<string, WorldCity> = {};
    const given = new Map<string, number>();
    // 照城 id 排序：除不盡的餘數從第一座起每座補 1，伺服器算得出同一個結果
    for (const cityId of allCityIds().sort()) {
        const ownerId = view.cityOwner[cityId] ?? '';
        const total = troops.get(ownerId);
        let garrison = 0;
        if (total !== undefined) {
            const share = Math.floor((total * BACKFILL_GARRISON_TENTHS) / 10);
            const count = view.cityCount[ownerId];
            const index = given.get(ownerId) ?? 0;
            garrison = Math.floor(share / count) + (index < share % count ? 1 : 0);
            given.set(ownerId, index + 1);
        }
        out[cityId] = { ownerId, garrison };
    }
    return out;
}

/** 空物件也算還沒發過歸屬（開關開著但還沒換季的存檔會寫 {}） */
export function citiesOrBackfill(saved: WorldSaveFields, seat: string, nations: readonly NationState[]): Readonly<Record<string, WorldCity>> {
    return saved.worldCities && Object.keys(saved.worldCities).length > 0 ? saved.worldCities : backfillWorldCities(seat, nations);
}

function stateOf(nations: readonly NationState[], saved: WorldSaveFields, seat: string, season: number): WorldState {
    const cities: Record<string, WorldCity> = { ...citiesOrBackfill(saved, seat, nations) };
    const gone = new Set<string>(nations.filter((n) => n.fallen).map((n) => n.id));
    for (const [id, c] of Object.entries(cities)) if (gone.has(c.ownerId)) cities[id] = { ownerId: '', garrison: 0 };
    // 這一季之外被滅的勢力（玩家打掉的）：牠的仗作罷、牠派的援兵撤走；城主表上沒有那座城的仗（壞資料）也作罷
    const broken = (w: WorldWar): boolean => gone.has(w.attackerId) || gone.has(w.defenderId) || !cities[w.cityId];
    const worldWars = (saved.worldWars ?? []).map((w): WorldWar => {
        if (w.outcome !== undefined) return w;
        if (broken(w)) return { ...w, attackerTroops: 0, officerIds: [], allies: [], endSeason: season, outcome: gone.has(w.attackerId) || gone.has(w.defenderId) ? 'lordFell' : 'withdrawn' };
        return { ...w, allies: w.allies.filter((a) => !gone.has(a.lordId)) };
    });
    const worldOfficers = { ...(saved.worldOfficers ?? {}) };
    for (const w of saved.worldWars ?? []) {
        if (w.outcome === undefined && broken(w)) {
            for (const o of w.officerIds) if (worldOfficers[o]?.status === 'marching') delete worldOfficers[o];
        }
    }
    const lords: Record<string, WorldLord> = {};
    const rulers: Record<string, WorldRuler> = { ...(saved.worldRulers ?? {}) };
    for (const n of nations) {
        const officerIds = officerIdsOf(n);
        lords[n.id] = {
            id: n.id, troops: Math.max(0, Math.floor(n.troops)), gold: Math.max(0, Math.floor(n.resources?.gold ?? 0)), food: Math.max(0, Math.floor(n.resources?.food ?? 0)),
            officerIds, fallen: n.fallen === true, playerRelation: n.relation, playerAllied: n.allied === true,
            personality: PROFILES[n.id]?.personality ?? {}, warAnyway: PROFILES[n.id]?.warAnyway === true,
        };
        const first = officerIds.find((o) => saved.worldOfficers?.[o]?.status !== 'dead');
        if (!rulers[n.id] && first) rulers[n.id] = { rulerId: first, successions: 0 };
    }
    return {
        season, lords, worldCities: cities, worldRulers: rulers,
        worldWars, worldPacts: saved.worldPacts ?? [],
        worldLordPlans: saved.worldLordPlans ?? {}, worldOfficers,
    };
}

export interface WorldLordSeasonResult {
    /** 本季新組成反霸聯盟時，被針對的那一家 */
    readonly antiHegemonId?: string;
    readonly world: RivalWorld;
    readonly saved: WorldSaveFields;
    readonly events: readonly LordWorldEvent[];
}

/** 玩家打下一塊領地時改哪一座城：和玩家的城相鄰者優先，其次照城 id；那家沒有城回 undefined */
export function captureTargetCity(cities: Readonly<Record<string, WorldCity>>, nationId: string, prefer: readonly string[] = []): string | undefined {
    const mine = (id: string): boolean => cities[id]?.ownerId === PLAYER_LORD_ID;
    const theirs = Object.keys(cities).filter((id) => cities[id].ownerId === nationId).sort();
    const wanted = prefer.find((id) => cities[id]?.ownerId === nationId);
    if (wanted !== undefined) return wanted;
    return theirs.find((id) => MAP.roads.some((r) => (r.from === id && mine(r.to)) || (r.to === id && mine(r.from)))) ?? theirs[0];
}

/** 城的級別與玩家打過去走的路（親自指揮出征的地形用） */
export function sortieGroundOf(cities: Readonly<Record<string, WorldCity>>, cityId: string): { tier?: string; road?: string } {
    const mine = (id: string): boolean => cities[id]?.ownerId === PLAYER_LORD_ID;
    const near = geo.roads.filter((r) => r.from === cityId || r.to === cityId);
    const road = near.find((r) => mine(r.from === cityId ? r.to : r.from)) ?? near[0];
    return { tier: geo.cities.find((c) => c.id === cityId)?.tier, road: road?.kind };
}

/** 玩家得勝拿下領地：改一座城的主人，並記一筆結局是攻下的戰事（存檔裡查得到 cityId） */
export function captureForPlayer(
    world: RivalWorld, saved: WorldSaveFields, seat: string, season: number, nationId: string, officerIds: readonly string[] = [],
    /** 先打這些城（被拿走的城要奪回） */
    prefer: readonly string[] = [],
): { saved: WorldSaveFields; cityId?: string } {
    const before = stateOf(world.nations, saved, seat, season);
    const cityId = captureTargetCity(before.worldCities, nationId, prefer);
    if (cityId === undefined) return { saved };
    const { state } = resolvePlayerAttack(before, cityId, true, 0, RULES);
    const war: WorldWar = {
        warId: `p${season}-${cityId}`, attackerId: PLAYER_LORD_ID, defenderId: nationId, cityId, startSeason: season, attackerTroops: 0,
        officerIds: officerIds.slice(0, 3), allies: [], rounds: [], endSeason: season, outcome: 'captured',
    };
    return {
        cityId,
        saved: normalizeWorldSaveFields({ ...saved, worldCities: state.worldCities, worldOfficers: state.worldOfficers, worldPacts: state.worldPacts, worldWars: [...state.worldWars, war] }),
    };
}

/** 被玩家打到一座城都不剩的勢力，勢力表也判滅亡（和天下資料一致）；沒有要改的就原樣回傳 */
export function markFallenByCities(world: RivalWorld, saved: WorldSaveFields): RivalWorld {
    const beaten = new Set((saved.worldWars ?? []).filter((w) => w.attackerId === PLAYER_LORD_ID && w.outcome === 'captured').map((w) => w.defenderId));
    const cities = Object.values(saved.worldCities ?? {});
    if (cities.length === 0) return world; // 城主表缺了或壞了：查不出誰沒有城，不判
    for (const c of cities) beaten.delete(c.ownerId);
    if (!world.nations.some((n) => !n.fallen && beaten.has(n.id))) return world;
    return { ...world, nations: world.nations.map((n): NationState => (n.fallen || !beaten.has(n.id) ? n : { ...n, fallen: true, troops: 0, territories: 0, atWar: false, allied: false })) };
}

/** 剛滅亡的勢力當場收兵：牠打人和打牠的仗作罷、牠派的援兵撤走（和換季時同一套）；沒有要改的就原樣回傳 */
export function endWarsOfFallen(saved: WorldSaveFields, nations: readonly NationState[], season: number): WorldSaveFields {
    const gone = new Set<string>(nations.filter((n) => n.fallen).map((n) => n.id));
    const over = (w: WorldWar): boolean => w.outcome === undefined && (gone.has(w.attackerId) || gone.has(w.defenderId));
    const helps = (w: WorldWar): boolean => w.outcome === undefined && w.allies.some((a) => gone.has(a.lordId));
    const wars = saved.worldWars ?? [];
    if (!wars.some((w) => over(w) || helps(w))) return saved;
    const worldOfficers = { ...(saved.worldOfficers ?? {}) };
    for (const w of wars) if (over(w)) for (const o of w.officerIds) if (worldOfficers[o]?.status === 'marching') delete worldOfficers[o];
    return {
        ...saved, worldOfficers,
        worldWars: wars.map((w): WorldWar => {
            if (over(w)) return { ...w, attackerTroops: 0, officerIds: [], allies: [], endSeason: season, outcome: 'lordFell' };
            return helps(w) ? { ...w, allies: w.allies.filter((a) => !gone.has(a.lordId)) } : w;
        }),
    };
}

/**
 * 和玩家結盟的諸侯停止攻打玩家；沒有要改的就原樣回傳。
 * 主攻是盟友：整場以和議收場，出征武將歸隊。助攻是盟友：只有那一家撤兵，其他國照打。
 */
export function endWarsWithAllies(saved: WorldSaveFields, nations: readonly NationState[], season: number): WorldSaveFields {
    const allies = new Set<string>(nations.filter((n) => n.allied === true && !n.fallen).map((n) => n.id));
    const onPlayer = (w: WorldWar): boolean => w.outcome === undefined && w.defenderId === PLAYER_LORD_ID;
    const stops = (w: WorldWar): boolean => onPlayer(w) && allies.has(w.attackerId);
    const helps = (a: WorldWar['allies'][number]): boolean => a.side === 'attacker' && allies.has(a.lordId);
    const wars = saved.worldWars ?? [];
    if (!wars.some((w) => stops(w) || (onPlayer(w) && w.allies.some(helps)))) return saved;
    const worldOfficers = { ...(saved.worldOfficers ?? {}) };
    for (const w of wars) if (stops(w)) for (const o of w.officerIds) if (worldOfficers[o]?.status === 'marching') delete worldOfficers[o];
    return {
        ...saved, worldOfficers,
        worldWars: wars.map((w): WorldWar => {
            if (stops(w)) return { ...w, attackerTroops: 0, officerIds: [], allies: [], endSeason: season, outcome: 'peace' };
            return onPlayer(w) ? { ...w, allies: w.allies.filter((a) => !helps(a)) } : w;
        }),
    };
}

/** 開關開著時領地數一律以城表為準（能不能得地跟著它走）；沒有要改的就原樣回傳 */
export function syncWorldTerritories(world: RivalWorld, saved: WorldSaveFields, seat: string): RivalWorld {
    const count = new Map<string, number>();
    for (const c of Object.values(citiesOrBackfill(saved, seat, world.nations))) count.set(c.ownerId, (count.get(c.ownerId) ?? 0) + 1);
    const want = (n: NationState): number => (n.fallen ? 0 : count.get(n.id) ?? 0);
    if (world.nations.every((n) => n.territories === want(n))) return world;
    return { ...world, nations: world.nations.map((n): NationState => (n.territories === want(n) ? n : { ...n, territories: want(n) })) };
}

/** 命令單亂數的存檔種子：由家族代號算，不另存 */
export function worldSeed(saveKey: string, season: number): number {
    return (season + 1) * 7919 + (lordHash(saveKey) % 65536);
}

/** 把決策層算完的兵、糧、金、滅亡寫回勢力表 */
function withLords(world: RivalWorld, state: WorldState): RivalWorld {
    const nations = world.nations.map((n): NationState => {
        const l = state.lords[n.id];
        if (!l || n.fallen) return n;
        return {
            ...n, troops: l.troops, territories: l.fallen ? 0 : citiesOf(state, n.id).length,
            ...(n.resources ? { resources: { ...n.resources, gold: clampResource('gold', l.gold), food: clampResource('food', l.food) } } : {}),
            ...(l.fallen ? { fallen: true, atWar: false, allied: false } : {}),
        };
    });
    return { ...world, nations };
}

export function runWorldLordSeason(world: RivalWorld, saved: WorldSaveFields, seat: string, season: number, saveKey = '',
    /** 這一季不會向玩家宣戰的諸侯（上了假消息當）；真的壓下一道宣戰才記進 held */
    holdBack?: { lords: ReadonlySet<string>; held: Set<string> },
    /** 諸侯坐大（?rivalGrowth=1）；不給＝照舊 */
    surge?: (state: WorldState) => RivalSurge,
    /** 放著不應戰會丟城（?rivalGrowth=1）；不給＝滿期收兵 */
    playerLoses?: (war: WorldWar, state: WorldState) => boolean,
    /** 群雄反霸（?rivalGrowth=1）：一家占城過門檻時，其他諸侯結盟 */
    antiHegemon = false): WorldLordSeasonResult {
    const raw = stateOf(world.nations, saved, seat, season);
    const boost = surge?.(raw);
    let before = boost?.state ?? raw;
    const seed = worldSeed(saveKey, season);
    const league = antiHegemon && ERA_RESCUE_TUNING.allianceAttacks
        ? antiHegemonPlan(before.worldCities, Object.values(before.lords), [], () => 0) : undefined;
    const members = new Set(league?.members ?? []);
    if (league) before = turnAgainstHegemon(before, league);
    const leagueRules: LordRules = { ...RULES, war: { ...RULES.war, minTroopRatio: RULES.war.minTroopRatio * (ERA_RESCUE_TUNING.allianceTroopRatio ?? 1) } };
    const rulesFor = (id: string): LordRules => (id === boost?.hegemonId ? hegemonRules(RULES) : members.has(id) ? leagueRules : RULES);
    const sheets = planLordSeason(before, (now, id) => {
        const rules = rulesFor(id);
        const seen = league && members.has(id) ? allianceWarView(now, league, id) : now;
        const sheet = decideLordOrders(buildLordSituation(seen, id, MAP, rules), rules, id === boost?.hegemonId ? boost.warsPerSeason : members.has(id) ? ERA_RESCUE_TUNING.allianceWarsPerSeason ?? 1 : 1);
        if (!holdBack?.lords.has(id)) return sheet;
        const orders = sheet.orders.filter((o) => !(o.kind === 'declareWar' && o.targetLordId === PLAYER_LORD_ID));
        if (orders.length === sheet.orders.length) return sheet;
        holdBack.held.add(id);
        return { ...sheet, orders };
    }, MAP, RULES, seed, rulesFor);
    const ran = runLordSeason(before, sheets, MAP, RULES, seed, rulesFor, playerLoses);
    const { events } = ran;
    // 流亡武將投靠要走招攬流程，這裡不提人選
    const plan = antiHegemon ? antiHegemonPlan(ran.state.worldCities, Object.values(ran.state.lords), [], () => 0) : undefined;
    const joined = plan ? applyAntiHegemon(ran.state, plan) : undefined;
    const state = joined?.state ?? ran.state;
    return {
        ...(plan && joined?.formed ? { antiHegemonId: plan.hegemonId } : {}),
        world: withLords(world, state),
        // 過一次整理：空的欄位不寫、超過上限的截掉，記憶體和讀回來的一致
        saved: normalizeWorldSaveFields({
            ...saved,
            worldCities: state.worldCities, worldWars: state.worldWars, worldPacts: state.worldPacts,
            worldLordPlans: state.worldLordPlans, worldOfficers: state.worldOfficers, worldRulers: state.worldRulers,
        }),
        events,
    };
}


/** 諸侯打玩家城的結果：改天下資料與勢力表；事件（warId、cityId、outcome、season）和換季那份同一種 */
export function defendForPlayer(
    world: RivalWorld, saved: WorldSaveFields, seat: string, season: number,
    warId: string, playerWon: boolean, attackerLoss: number, defenderLoss = 0, keepCity = false,
): WorldLordSeasonResult {
    const { state, events } = resolvePlayerDefense(stateOf(world.nations, saved, seat, season), warId, playerWon, attackerLoss, RULES, defenderLoss, keepCity);
    if (events.length === 0) return { world, saved, events };
    return {
        world: withLords(world, state),
        saved: normalizeWorldSaveFields({
            ...saved, worldCities: state.worldCities, worldWars: state.worldWars, worldPacts: state.worldPacts,
            worldLordPlans: state.worldLordPlans, worldOfficers: state.worldOfficers,
        }),
        events,
    };
}
