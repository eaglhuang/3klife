/**
 * EraRescue — 天下大亂（洗牌救玩家，草稿未接）與群雄反霸（WorldLordSeason 呼叫，?rivalGrowth=1）。
 * 接線只要呼叫 eraRescueStep，再用 reviveNations 把復起的勢力寫回勢力表。
 * Unity 對照：一個無狀態的規則類。
 */
import data from '../../../resources/data/era-rescue.provisional.json';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { pactOf, type WorldState } from '../../shared/lords/WorldState';
import type { WorldCity, WorldPact, WorldWar } from '../../shared/lords/WorldTruth';
import type { NationState, RivalWorld } from './RivalNations';
import { siegeLordName, type SiegeTr } from './SiegeText';

export interface EraRescueTuning {
    readonly dominanceRatio: number;
    readonly collapseSeasons: number;
    readonly hegemonKeepRatio: number;
    readonly antiHegemonRatio: number;
    /** 結盟期間成員只挑霸主打 */
    readonly allianceAttacks?: boolean;
    /** 打霸主時出兵門檻（守軍倍率）乘上這個數 */
    readonly allianceTroopRatio?: number;
    /** 大於 1 才會讓出兵排在守備、募兵前面 */
    readonly allianceWarsPerSeason?: number;
    readonly shuffleTruceSeasons: number;
    readonly reviveTroopsPerCity: number;
    readonly reviveFood: number;
    readonly allianceSeasons: number;
}

export const ERA_RESCUE_TUNING: EraRescueTuning = data;

type Cities = Readonly<Record<string, WorldCity>>;
export interface RescueLord { readonly id: string; readonly fallen?: boolean }

/** 占城最多的諸侯（同數取 id 小的）與他占「有主城」的比例；玩家不算霸主 */
export function hegemonOf(cities: Cities): { id: string; ratio: number } | undefined {
    const count = new Map<string, number>();
    let owned = 0;
    for (const city of Object.values(cities)) {
        if (!city.ownerId) continue;
        owned += 1;
        if (city.ownerId !== PLAYER_LORD_ID) count.set(city.ownerId, (count.get(city.ownerId) ?? 0) + 1);
    }
    const top = Array.from(count.entries()).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    return top ? { id: top[0], ratio: top[1] / owned } : undefined;
}

export type ShuffleReason = 'dominance' | 'collapse';

/**
 * 要不要洗牌。玩家占再多都不觸發。
 * 「連續 N 季只剩最後一城」由戰事紀錄推：最後一次丟城後滿 N 季仍只有一城（不加存檔欄位；沒丟過城不算）。
 */
export function shuffleReason(cities: Cities, wars: readonly WorldWar[], season: number, tuning = ERA_RESCUE_TUNING): ShuffleReason | undefined {
    const hegemon = hegemonOf(cities);
    if (!hegemon) return undefined;
    if (hegemon.ratio >= tuning.dominanceRatio) return 'dominance';
    if (Object.values(cities).filter((c) => c.ownerId === PLAYER_LORD_ID).length > 1) return undefined;
    const lost = wars.filter((w) => w.defenderId === PLAYER_LORD_ID && w.outcome === 'captured').map((w) => w.endSeason ?? w.startSeason);
    return lost.length > 0 && season - Math.max(...lost) >= tuning.collapseSeasons ? 'collapse' : undefined;
}

export interface ShuffleResult {
    readonly cities: Record<string, WorldCity>;
    readonly hegemonId: string;
    /** 原本滅亡、這次分到城而復起的諸侯 */
    readonly revived: readonly string[];
}

/** 霸主留一部分，其餘一座一座分給目前城最少的群雄；玩家的城與無主城不動 */
export function shuffleCities(cities: Cities, lords: readonly RescueLord[], tuning = ERA_RESCUE_TUNING): ShuffleResult | undefined {
    const hegemon = hegemonOf(cities);
    const others = lords.map((l) => l.id).filter((id) => id !== PLAYER_LORD_ID && id !== hegemon?.id).sort();
    if (!hegemon || others.length === 0) return undefined;
    const held = Object.keys(cities).filter((id) => cities[id].ownerId === hegemon.id).sort();
    const keep = Math.max(1, Math.ceil(held.length * tuning.hegemonKeepRatio));
    const count = new Map<string, number>(others.map((id) => [id, 0]));
    for (const c of Object.values(cities)) if (count.has(c.ownerId)) count.set(c.ownerId, count.get(c.ownerId)! + 1);
    const next: Record<string, WorldCity> = { ...cities };
    const gained = new Set<string>();
    for (const cityId of held.slice(keep)) {
        const to = others.reduce((best, id) => (count.get(id)! < count.get(best)! ? id : best), others[0]);
        next[cityId] = { ...next[cityId], ownerId: to };
        count.set(to, count.get(to)! + 1);
        gained.add(to);
    }
    return { cities: next, hegemonId: hegemon.id, revived: lords.filter((l) => l.fallen && gained.has(l.id)).map((l) => l.id).sort() };
}

export interface AntiHegemonPlan {
    readonly hegemonId: string;
    /** 聯手的諸侯（彼此停戰、矛頭向霸主） */
    readonly members: readonly string[];
    /** 來投靠的流亡武將；走既有招攬流程，沒有人選就不提 */
    readonly exileOfficerId?: string;
}

/** 諸侯占到門檻（未達洗牌線）時的反霸提議；exiles＝呼叫端給的現有滅亡國武將名單（FallenOfficerMarket） */
export function antiHegemonPlan(
    cities: Cities, lords: readonly RescueLord[], exiles: readonly string[], random: () => number, tuning = ERA_RESCUE_TUNING,
): AntiHegemonPlan | undefined {
    const hegemon = hegemonOf(cities);
    if (!hegemon || hegemon.ratio < tuning.antiHegemonRatio || hegemon.ratio >= tuning.dominanceRatio) return undefined;
    const members = lords.filter((l) => !l.fallen && l.id !== hegemon.id && l.id !== PLAYER_LORD_ID).map((l) => l.id).sort();
    const pool = [...exiles].sort();
    const exileOfficerId = pool.length > 0 ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] : undefined;
    return { hegemonId: hegemon.id, members, ...(exileOfficerId ? { exileOfficerId } : {}) };
}

/** 守軍是總兵的一部分：照舊存檔補值的比例（六成）平均分到各城 */
const GARRISON_TENTHS = 6;

/** 寫一筆盟約或停戰；回傳新的清單 */
function withPact(pacts: readonly WorldPact[], state: WorldState, x: string, y: string, change: Partial<WorldPact>): WorldPact[] {
    const next: WorldPact = { ...pactOf(state, x, y), ...change };
    return [...pacts.filter((p) => p.a !== next.a || p.b !== next.b), next];
}

export interface ShuffleApplied { readonly state: WorldState; readonly hegemonId: string; readonly revived: readonly string[] }

/** 洗牌落到天下資料：分城、守軍重排、進行中的仗全部作罷、諸侯彼此停戰、復起勢力給兵糧 */
export function applyShuffle(state: WorldState, tuning = ERA_RESCUE_TUNING): ShuffleApplied | undefined {
    const plan = shuffleCities(state.worldCities, Object.values(state.lords), tuning);
    if (!plan) return undefined;
    const season = state.season;
    const count = (cities: Cities, id: string): number => Object.values(cities).filter((c) => c.ownerId === id).length;
    const marching = new Set<string>();
    const worldWars = state.worldWars.map((w): WorldWar => {
        if (w.outcome !== undefined) return w;
        for (const o of w.officerIds) marching.add(o);
        return { ...w, attackerTroops: 0, officerIds: [], allies: [], endSeason: season, outcome: 'withdrawn' };
    });
    const worldOfficers = { ...state.worldOfficers };
    marching.forEach((o) => { if (worldOfficers[o]?.status === 'marching') delete worldOfficers[o]; });
    const lords = { ...state.lords };
    const before = count(state.worldCities, plan.hegemonId);
    const hegemon = lords[plan.hegemonId];
    // 霸主丟了城，兵也照比例少
    lords[plan.hegemonId] = { ...hegemon, troops: Math.floor(hegemon.troops * count(plan.cities, plan.hegemonId) / before) };
    for (const id of plan.revived) lords[id] = { ...lords[id], fallen: false, troops: count(plan.cities, id) * tuning.reviveTroopsPerCity, food: tuning.reviveFood };
    const cities: Record<string, WorldCity> = { ...plan.cities };
    for (const [cityId, city] of Object.entries(cities)) {
        const lord = lords[city.ownerId];
        if (!lord) continue; // 玩家的城、無主城不動
        cities[cityId] = { ...city, garrison: Math.floor((lord.troops * GARRISON_TENTHS) / 10 / count(plan.cities, city.ownerId)) };
    }
    const alive = Object.keys(lords).filter((id) => !lords[id].fallen).sort();
    let worldPacts: readonly WorldPact[] = state.worldPacts;
    for (const a of alive) for (const b of alive) {
        if (a < b) worldPacts = withPact(worldPacts, state, a, b, { alliedUntil: 0, truceUntil: season + tuning.shuffleTruceSeasons });
    }
    return {
        state: { ...state, lords, worldCities: cities, worldWars, worldOfficers, worldPacts },
        hegemonId: plan.hegemonId, revived: plan.revived,
    };
}

/** 反霸：成員彼此結盟（諸侯決策本來就不打盟友）、對霸主翻臉。回傳有沒有新結的盟（沒有就不必再通知） */
export function applyAntiHegemon(state: WorldState, plan: AntiHegemonPlan, tuning = ERA_RESCUE_TUNING): { state: WorldState; formed: boolean } {
    let worldPacts: readonly WorldPact[] = state.worldPacts;
    let formed = false;
    for (const a of plan.members) {
        for (const b of plan.members) {
            if (a >= b || pactOf(state, a, b).alliedUntil > state.season) continue;
            formed = true;
            worldPacts = withPact(worldPacts, state, a, b, { alliedUntil: state.season + tuning.allianceSeasons });
        }
        const p = pactOf(state, a, plan.hegemonId);
        if (p.alliedUntil > state.season) {
            worldPacts = withPact(worldPacts, state, a, plan.hegemonId, { alliedUntil: 0, relation: Math.max(-100, p.relation - 30) });
        }
    }
    return { state: { ...state, worldPacts }, formed };
}

/** 成員對霸主真的翻臉（寫進天下：出兵要師出有名，執行時也會再核一次） */
export function turnAgainstHegemon(state: WorldState, plan: AntiHegemonPlan): WorldState {
    let worldPacts: readonly WorldPact[] = state.worldPacts;
    for (const member of plan.members) worldPacts = withPact(worldPacts, state, member, plan.hegemonId, { truceUntil: 0, alliedUntil: 0, relation: -100 });
    return { ...state, worldPacts };
}

/** 只給「這位成員挑戰事」用的天下：和其他諸侯停戰、視同和玩家結盟、和霸主翻臉。不寫回 */
export function allianceWarView(state: WorldState, plan: AntiHegemonPlan, memberId: string): WorldState {
    let worldPacts: readonly WorldPact[] = state.worldPacts;
    for (const other of Object.keys(state.lords)) {
        if (other === memberId) continue;
        if (other === plan.hegemonId) continue;
        const change: Partial<WorldPact> = { truceUntil: state.season + 1 };
        worldPacts = withPact(worldPacts, state, memberId, other, change);
    }
    const member = state.lords[memberId];
    return { ...state, worldPacts, lords: { ...state.lords, [memberId]: { ...member, playerAllied: true, warAnyway: true } } };
}

export interface EraRescueStep {
    readonly kind: 'shuffle' | 'antiHegemon' | 'none';
    readonly state: WorldState;
    readonly hegemonId?: string;
    readonly revived: readonly string[];
    readonly exileOfficerId?: string;
    readonly shuffleReason?: ShuffleReason;
}

/** 接線的唯一入口：諸侯這一季結算完之後呼叫一次 */
export function eraRescueStep(state: WorldState, exiles: readonly string[], random: () => number, tuning = ERA_RESCUE_TUNING): EraRescueStep {
    const reason = shuffleReason(state.worldCities, state.worldWars, state.season, tuning);
    const shuffled = reason ? applyShuffle(state, tuning) : undefined;
    if (shuffled) return { kind: 'shuffle', ...shuffled, shuffleReason: reason };
    const plan = antiHegemonPlan(state.worldCities, Object.values(state.lords), exiles, random, tuning);
    const joined = plan ? applyAntiHegemon(state, plan, tuning) : undefined;
    if (!plan || !joined?.formed) return { kind: 'none', state, revived: [] };
    return { kind: 'antiHegemon', state: joined.state, hegemonId: plan.hegemonId, revived: [], ...(plan.exileOfficerId ? { exileOfficerId: plan.exileOfficerId } : {}) };
}

/** 復起的勢力寫回勢力表（平常的回寫不會讓滅亡的勢力復活） */
export function reviveNations(world: RivalWorld, step: EraRescueStep): RivalWorld {
    if (step.revived.length === 0) return world;
    const back = new Set(step.revived);
    return {
        ...world,
        nations: world.nations.map((n): NationState => (back.has(n.id)
            ? { ...n, fallen: false, troops: step.state.lords[n.id].troops, territories: Object.values(step.state.worldCities).filter((c) => c.ownerId === n.id).length }
            : n)),
    };
}

export function eraRescueLines(step: EraRescueStep, tr: SiegeTr): string[] {
    if (step.kind === 'none' || !step.hegemonId) return [];
    const name = siegeLordName(step.hegemonId);
    if (step.kind === 'antiHegemon') return [tr('ui.era.anti', '群雄聯手對抗{0}，彼此停戰', name)];
    return [
        tr('ui.era.shuffle', '天下大亂：{0}的版圖分崩離析，諸侯暫時停戰', name),
        ...(step.revived.length > 0 ? [tr('ui.era.revived', '{0}趁亂再起', step.revived.map(siegeLordName).join('、'))] : []),
    ];
}
