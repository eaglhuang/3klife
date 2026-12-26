// @spec-source → 天下征戰包圍規則（總PM 2026-12-26 定案；docs/design/conquest-phase1-assessment.md §5）
/**
 * SiegeRules — 被圍判定（純 TS，敵我同一套）。不讀寫存檔、不接畫面、不改戰鬥。
 * Unity 對照：一個靜態規則類別，輸入城主表與邦交查詢，輸出被圍名單。
 *
 * 規則：
 * - 同一勢力路路相連的城是一群。
 * - 一般群（不含主城）：群外鄰城沒有任何願意通商的勢力 → 被圍。
 * - 主城群：含主城不超過 homeGroupMax 座，且群外每一座鄰城都在交戰中的敵人手上、沒有通商對象 → 被圍；
 *   群再大就不算圍。中立（沒交戰）的鄰城擋在旁邊也不算。
 * - 下一季才生效：第一次符合只預警，上季末與本季末都符合（且城主沒換）才算被圍。
 */
import rules from '../../../resources/data/world-siege-rules.v1.json';

export interface SiegeWorld {
    /** 城 id → 相鄰城 id（雙向） */
    readonly adjacency: Readonly<Record<string, readonly string[]>>;
    /** 城 id → 勢力 id；沒有主人的城不列或填 'none' */
    readonly owners: Readonly<Record<string, string>>;
    /** 勢力 id → 主城 id；已無主城的勢力不列 */
    readonly homes: Readonly<Record<string, string>>;
    /** partner 願不願意跟 nation 通商（沒交戰且結盟或友好、或停戰期內） */
    trades(nation: string, partner: string): boolean;
    atWar(a: string, b: string): boolean;
}

/** 城 id → 當時的城主；上一季末符合被圍條件的城 */
export type SiegeMarks = Readonly<Record<string, string>>;

export interface SiegeSeason {
    /** 本季生效被圍（士氣、存糧照被圍結算） */
    readonly besieged: readonly string[];
    /** 本季只預警：下一季末還是這樣就被圍 */
    readonly warned: readonly string[];
    /** 下一季傳回來的記錄（要跟著存檔） */
    readonly marks: SiegeMarks;
}

/** 解圍辦法：打下這座鄰城，或讓這個勢力願意通商 */
export type SiegeRelief = { readonly kind: 'capture'; readonly cityId: string } | { readonly kind: 'peace'; readonly nationId: string };

export const HOME_GROUP_MAX: number = rules.homeGroupMax;

const NO_OWNER = 'none';

export function adjacencyOf(roads: readonly { from: string; to: string }[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const link = (a: string, b: string): void => {
        const list = out[a] ?? (out[a] = []);
        if (!list.includes(b)) list.push(b);
    };
    for (const r of roads) { link(r.from, r.to); link(r.to, r.from); }
    return out;
}

/** 和 cityId 同勢力、路路相連的一群（含自己）；無主城回空 */
export function groupOf(world: SiegeWorld, cityId: string): string[] {
    const owner = world.owners[cityId];
    if (!owner || owner === NO_OWNER) return [];
    const seen = new Set([cityId]);
    const queue = [cityId];
    while (queue.length) {
        for (const next of world.adjacency[queue.pop()!] ?? []) {
            if (!seen.has(next) && world.owners[next] === owner) { seen.add(next); queue.push(next); }
        }
    }
    return Array.from(seen);
}

function outerCities(world: SiegeWorld, group: readonly string[]): string[] {
    const inside = new Set(group);
    return Array.from(new Set(group.flatMap((c) => world.adjacency[c] ?? []))).filter((c) => !inside.has(c)).sort();
}

function groupBesieged(world: SiegeWorld, group: readonly string[], homeGroupMax: number): boolean {
    const owner = world.owners[group[0]];
    const outer = outerCities(world, group).map((c) => world.owners[c] ?? NO_OWNER);
    if (outer.some((o) => o !== NO_OWNER && world.trades(owner, o))) return false;
    const home = world.homes[owner];
    if (!home || !group.includes(home)) return true;
    if (group.length > homeGroupMax) return false;
    return outer.length > 0 && outer.every((o) => o !== NO_OWNER && world.atWar(owner, o));
}

/** 照目前局面，哪些城符合被圍條件（還沒算下一季才生效） */
export function besiegedNow(world: SiegeWorld, homeGroupMax = HOME_GROUP_MAX): string[] {
    const done = new Set<string>();
    const out: string[] = [];
    for (const cityId of Object.keys(world.owners).sort()) {
        if (done.has(cityId)) continue;
        const group = groupOf(world, cityId);
        group.forEach((c) => done.add(c));
        if (group.length && groupBesieged(world, group, homeGroupMax)) out.push(...group);
    }
    return out.sort();
}

/** 季末結算一次：previous 是上一季回傳的 marks（第一季給空物件） */
export function advanceSiege(world: SiegeWorld, previous: SiegeMarks, homeGroupMax = HOME_GROUP_MAX): SiegeSeason {
    const besieged: string[] = [];
    const warned: string[] = [];
    const marks: Record<string, string> = {};
    for (const cityId of besiegedNow(world, homeGroupMax)) {
        const owner = world.owners[cityId];
        marks[cityId] = owner;
        (previous[cityId] === owner ? besieged : warned).push(cityId);
    }
    return { besieged, warned, marks };
}

/** 打下 cityId 之後的局面：出征開打當下就和原城主交戰（不再通商），所以原本中立的其他鄰城會變成敵城 */
export function afterCapture(world: SiegeWorld, cityId: string, attacker: string): SiegeWorld {
    const loser = world.owners[cityId] ?? NO_OWNER;
    const foes = (a: string, b: string): boolean => loser !== NO_OWNER && ((a === attacker && b === loser) || (a === loser && b === attacker));
    return {
        ...world,
        owners: { ...world.owners, [cityId]: attacker },
        atWar: (a, b) => foes(a, b) || world.atWar(a, b),
        trades: (a, b) => !foes(a, b) && world.trades(a, b),
    };
}

/**
 * 預警與城卡用：哪一步做了，這座城就不再符合被圍條件。
 * 每個辦法都實際套一次同一支判定，不另寫第二套規則。
 */
export function siegeReliefs(world: SiegeWorld, cityId: string, homeGroupMax = HOME_GROUP_MAX): SiegeRelief[] {
    const group = groupOf(world, cityId);
    if (!group.length || !groupBesieged(world, group, homeGroupMax)) return [];
    const owner = world.owners[cityId];
    const outer = outerCities(world, group);
    const holders = Array.from(new Set(outer.map((c) => world.owners[c] ?? NO_OWNER))).filter((n) => n !== NO_OWNER).sort();
    const free = (w: SiegeWorld): boolean => !groupBesieged(w, groupOf(w, cityId), homeGroupMax);
    const captures: SiegeRelief[] = outer
        .filter((c) => free(afterCapture(world, c, owner)))
        .map((c) => ({ kind: 'capture', cityId: c }));
    const peaces: SiegeRelief[] = holders
        .filter((n) => free({
            ...world,
            trades: (a, b) => (a === owner && b === n) || world.trades(a, b),
            atWar: (a, b) => !((a === owner && b === n) || (a === n && b === owner)) && world.atWar(a, b),
        }))
        .map((n) => ({ kind: 'peace', nationId: n }));
    return [...captures, ...peaces];
}

/**
 * 連續被圍幾季（含本季）：城 id → 季數；本季沒生效被圍的城不列（解圍、換城主都會歸零重算）。
 * 給戰鬥端的 `defenderSiegeTurns` 用；記錄要跟著存檔。
 */
export function advanceSiegeTurns(previous: Readonly<Record<string, number>>, season: SiegeSeason): Record<string, number> {
    const out: Record<string, number> = {};
    for (const cityId of season.besieged) out[cityId] = (previous[cityId] ?? 0) + 1;
    return out;
}
