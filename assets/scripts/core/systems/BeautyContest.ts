/**
 * BeautyContest — 美女大會比賽邏輯（純邏輯，不依賴 cc，不做畫面）
 *
 * 規格：docs/遊戲規格文件/系統規格書/美女大會比賽規則規格書.md（doc_spec_1598）
 * 數值與姓名池：assets/resources/data/beauty-contest/*.json（暫定）
 *
 * 流程分兩段，讓畫面能在決賽前讓玩家選「小動作」的應對：
 *   1. startBeautyContest(input)：64 人生成、初賽、複賽、復活、16 強保底，回傳 pendingSmallMoves。
 *   2. finishBeautyContest(state, choices)：決賽、8 強排名、獎勵、人脈池。
 *
 * 種子可重現：同一 season＋citySeed＋參賽者輸入，必得同一結果。
 * 存檔只寫種子與 8 強名單（toBeautyContestSave），其餘重新生成。
 */
import config from '../../../resources/data/beauty-contest/beauty-contest-config.json';
import factionsData from '../../../resources/data/beauty-contest/beauty-contest-factions.json';
import namesData from '../../../resources/data/beauty-contest/beauty-contest-names.json';
import { makeRng, pickWeighted } from '../life/LifeSeedRng';

export const STAT_KEYS = ['talent', 'poetry', 'poise', 'popularity'] as const;
export type StatKey = typeof STAT_KEYS[number];
export type ContestStats = Readonly<Record<StatKey, number>>;

export type ContestSide = 'player' | 'npc' | 'commoner';
export type ContestRelation = 'friendly' | 'neutral' | 'hostile';
export type OriginId = 'noble' | 'dojo' | 'street' | 'village';
export type SmallMoveChoice = 'defuse' | 'counter' | 'ignore';

/** 比賽中的參賽者（不含素人背後勢力以外的私密資料） */
export interface ContestEntrant {
    readonly id: string;
    readonly name: string;
    readonly side: ContestSide;
    readonly stats: ContestStats;
    readonly origin?: OriginId;
    readonly factionId?: string;
    readonly factionName?: string;
    readonly potential?: number;
    readonly jade?: StatKey | null;
}

export interface ContestPlayerEntry {
    readonly id: string;
    readonly name: string;
    readonly stats: ContestStats;
}

export interface BeautyContestInput {
    readonly season: number;
    /** 城市代號，與屆數合成種子 */
    readonly citySeed: string;
    /** 玩家方參賽（上限 playerMaxEntries） */
    readonly players: readonly ContestPlayerEntry[];
    /** NPC 紅顏參賽 */
    readonly npcs: readonly ContestPlayerEntry[];
    /** 玩家既有道場（裁決 1：偶爾有弟子參賽） */
    readonly playerDojos?: readonly { readonly id: string; readonly name: string }[];
    /** 勢力 id → 與玩家的關係；缺項視為中立 */
    readonly relations?: Readonly<Record<string, ContestRelation>>;
    /** 參賽者 id → 應援分（只加在復活挑戰） */
    readonly cheers?: Readonly<Record<string, number>>;
}

export interface StageScore {
    readonly id: string;
    readonly score: number;
}

export interface StageRecord {
    readonly stage: 'prelim' | 'semi' | 'final';
    readonly scores: readonly StageScore[];
    readonly advanced: readonly string[];
}

export interface RevivalRecord {
    readonly id: string;
    readonly won: boolean;
    readonly challengerValue: number;
    readonly cutoffId: string;
}

export interface SmallMoveEvent {
    readonly id: string;
    readonly kind: string;
    readonly actorId: string;
    readonly targetId: string;
    readonly headlineKey: string;
    readonly counterKey: string;
}

/** 階段一的狀態：純資料，可序列化重算 */
export interface BeautyContestState {
    readonly season: number;
    readonly seed: string;
    readonly entrants: readonly ContestEntrant[];
    readonly finalists: readonly string[];
    readonly eliminated: readonly string[];
    readonly relations: Readonly<Record<string, ContestRelation>>;
    readonly cheers: Readonly<Record<string, number>>;
    readonly stageRecords: readonly StageRecord[];
    readonly sameFactionBoosts: readonly { readonly factionId: string; readonly ids: readonly string[] }[];
    readonly revived: readonly RevivalRecord[];
    readonly guaranteeSwaps: readonly { readonly inId: string; readonly outId: string }[];
    readonly guaranteeShortfall: number;
    readonly pendingSmallMoves: readonly SmallMoveEvent[];
}

export interface NetworkEntry {
    readonly id: string;
    readonly name: string;
    readonly origin: OriginId | undefined;
    readonly factionId: string | undefined;
    readonly factionName: string | undefined;
    readonly potential: number;
    readonly jade: boolean;
    readonly rank: number;
    readonly season: number;
}

export interface ContestReward {
    readonly entrantId: string;
    readonly side: ContestSide;
    readonly rank: number;
    readonly fame: number;
    readonly favor: number;
    readonly title?: string;
    readonly titleStat?: Readonly<Partial<Record<StatKey, number>>>;
    readonly lingyu: number;
    readonly beautyTicket: number;
    readonly treasure?: string;
}

export interface BeautyContestResult {
    readonly season: number;
    readonly seed: string;
    readonly stageRecords: readonly StageRecord[];
    readonly finalOrder: readonly StageScore[];
    readonly podium: readonly string[];
    readonly topEight: readonly string[];
    readonly revived: readonly RevivalRecord[];
    readonly guaranteeSwaps: readonly { readonly inId: string; readonly outId: string }[];
    readonly smallMoveOutcomes: readonly { readonly eventId: string; readonly choice: SmallMoveChoice }[];
    readonly rewards: readonly ContestReward[];
    readonly network: readonly NetworkEntry[];
    readonly factionFavorDeltas: readonly { readonly factionId: string; readonly delta: number }[];
}

/** 玩家女將參賽期間，該季不能做的事（規格 §8A 代價）。 */
export const BEAUTY_CONTEST_SEASON_LOCK: readonly string[] = Object.freeze(['domestic', 'practice', 'battle']);

interface Cfg {
    totalSlots: number; npcRedCount: number; playerMaxEntries: number;
    prelimKeep: number; semiKeep: number; finalTopCount: number; minCommonersInFinal16: number;
    weights: Record<StatKey, number>;
    stat: { mean: number; sd: number; min: number; max: number; cap: number };
    jade: { rate: number; bonus: number; cap: number; potentialMin: number };
    potential: { min: number; max: number };
    playerDojoShare: number;
    relationPopularity: Record<ContestRelation, number>;
    sameFactionBonus: { minAdvance: number; popularity: number };
    smallMove: { chance: number; counterPenalty: number; playerPenalty: number };
    revive: { maxPerContest: number; minPopularity: number };
    finalNoise: number;
    jadeFavorBonus: number;
    rewards: {
        tiers: { rank: number; fame: number; favor: number; title: string; titleStat: Partial<Record<StatKey, number>>; lingyu: number; beautyTicket: number; treasure: string | null }[];
        rankFourToEight: { fame: number; favor: number; lingyu: number; beautyTicket: number; treasure: string | null };
        treasurePool: string[];
    };
    origins: { id: OriginId; weight: number; bonus: Partial<Record<StatKey, number>>; jadeMultiplier: number }[];
    smallMoves: { id: string; headlineKey: string; counterKey: string }[];
}

const CFG = config as unknown as Cfg;
const FACTIONS = factionsData as unknown as {
    families: { id: string; name: string }[];
    dojos: { id: string; name: string }[];
};
const NAMES = namesData as unknown as { surnames: string[]; givenNames: string[]; blockedSubstrings: string[] };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 常態分佈（Box-Muller），固定使用兩個亂數，保證可重現。 */
function normal(rng: () => number, mean: number, sd: number): number {
    const u1 = Math.max(rng(), 1e-12);
    const u2 = rng();
    return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function pickOne<T>(items: readonly T[], rng: () => number): T {
    return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function isBlockedName(name: string): boolean {
    return NAMES.blockedSubstrings.some((b) => name.includes(b));
}

/** 姓名：姓氏 × 名字，避開封鎖清單與同屆重名；隨機不中則線性掃描。 */
function pickName(rng: () => number, used: Set<string>): string {
    for (let attempt = 0; attempt < 200; attempt++) {
        const name = pickOne(NAMES.surnames, rng) + pickOne(NAMES.givenNames, rng);
        if (!used.has(name) && !isBlockedName(name)) { used.add(name); return name; }
    }
    for (const s of NAMES.surnames) {
        for (const g of NAMES.givenNames) {
            const name = s + g;
            if (!used.has(name) && !isBlockedName(name)) { used.add(name); return name; }
        }
    }
    throw new Error('beauty-contest: 姓名池已用盡');
}

function pickOrigin(rng: () => number): Cfg['origins'][number] {
    const idx = pickWeighted(CFG.origins.map((o) => o.weight), rng);
    return CFG.origins[Math.max(0, idx)];
}

/** 生成素人（種子可重現）。每位素人固定消耗的亂數順序：出身、四項能力、璞玉、璞玉項、潛力、勢力、姓名。 */
export function generateCommoners(
    season: number,
    citySeed: string,
    count: number,
    playerDojos: readonly { readonly id: string; readonly name: string }[] = [],
): ContestEntrant[] {
    const rng = makeRng(`beauty-contest:${season}:${citySeed}`);
    const used = new Set<string>();
    const out: ContestEntrant[] = [];
    for (let i = 0; i < count; i++) {
        const origin = pickOrigin(rng);
        const base: Record<StatKey, number> = { talent: 0, poetry: 0, poise: 0, popularity: 0 };
        for (const k of STAT_KEYS) {
            base[k] = clamp(normal(rng, CFG.stat.mean, CFG.stat.sd), CFG.stat.min, CFG.stat.max);
        }
        for (const k of STAT_KEYS) {
            base[k] = clamp(base[k] + (origin.bonus[k] ?? 0), 0, CFG.stat.cap);
        }
        const jadeRoll = rng();
        const potentialRoll = CFG.potential.min + Math.floor(rng() * (CFG.potential.max - CFG.potential.min + 1));
        const jadeStatRoll = pickOne(STAT_KEYS, rng);
        let jade: StatKey | null = null;
        let potential = Math.min(CFG.potential.max, potentialRoll);
        if (jadeRoll < CFG.jade.rate * origin.jadeMultiplier) {
            jade = jadeStatRoll;
            base[jade] = Math.max(base[jade], Math.min(CFG.jade.cap, base[jade] + CFG.jade.bonus));
            potential = Math.max(CFG.jade.potentialMin, potential);
        }
        let factionId: string | undefined;
        let factionName: string | undefined;
        if (origin.id === 'noble') {
            const f = pickOne(FACTIONS.families, rng);
            factionId = f.id; factionName = f.name;
        } else if (origin.id === 'dojo') {
            const f = pickOne(FACTIONS.dojos, rng);
            factionId = f.id; factionName = f.name;
            if (playerDojos.length > 0 && rng() < CFG.playerDojoShare) {
                const d = pickOne(playerDojos, rng);
                factionId = d.id; factionName = d.name;
            }
        } else {
            rng(); // 市井與鄉野不掛勢力，但保持亂數順序一致
        }
        const name = pickName(rng, used);
        out.push({
            id: `commoner-${season}-${i}`,
            name,
            side: 'commoner',
            stats: Object.freeze({ ...base }),
            origin: origin.id,
            factionId,
            factionName,
            potential,
            jade,
        });
    }
    return out;
}

function relationOf(e: ContestEntrant, relations: Readonly<Record<string, ContestRelation>>): ContestRelation {
    if (e.side !== 'commoner' || !e.factionId) return 'neutral';
    return relations[e.factionId] ?? 'neutral';
}

/** 綜合分：權重加總，人氣含勢力好感修正（只在評分時套用）。 */
export function scoreEntrant(e: ContestEntrant, relations: Readonly<Record<string, ContestRelation>>): number {
    const pop = clamp(e.stats.popularity + CFG.relationPopularity[relationOf(e, relations)], 0, 100);
    const w = CFG.weights;
    return w.talent * e.stats.talent + w.poetry * e.stats.poetry + w.poise * e.stats.poise + w.popularity * pop;
}

function compareRank(a: StageScore & { talent: number }, b: StageScore & { talent: number }): number {
    if (b.score !== a.score) return b.score - a.score;
    if (b.talent !== a.talent) return b.talent - a.talent;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function rankEntrants(
    list: readonly ContestEntrant[],
    relations: Readonly<Record<string, ContestRelation>>,
): (StageScore & { talent: number })[] {
    return list
        .map((e) => ({ id: e.id, score: round2(scoreEntrant(e, relations)), talent: e.stats.talent }))
        .sort(compareRank);
}

function round2(v: number): number {
    return Math.round(v * 100) / 100;
}

function validateInput(input: BeautyContestInput): void {
    if (input.players.length > CFG.playerMaxEntries) {
        throw new RangeError(`beauty-contest: 玩家方最多 ${CFG.playerMaxEntries} 人，收到 ${input.players.length}`);
    }
    const commonerCount = CFG.totalSlots - input.players.length - input.npcs.length;
    if (commonerCount < 0) throw new RangeError('beauty-contest: 名額超過總名額');
    const ids = [...input.players, ...input.npcs].map((p) => p.id);
    if (new Set(ids).size !== ids.length) throw new RangeError('beauty-contest: 參賽者 id 重複');
}

/** 階段一：生成素人、初賽、複賽、復活、16 強保底、排定小動作。 */
export function startBeautyContest(input: BeautyContestInput): BeautyContestState {
    validateInput(input);
    const seed = `beauty-contest:${input.season}:${input.citySeed}`;
    const relations: Readonly<Record<string, ContestRelation>> = { ...(input.relations ?? {}) };
    const cheers: Readonly<Record<string, number>> = { ...(input.cheers ?? {}) };
    const commonerCount = CFG.totalSlots - input.players.length - input.npcs.length;
    const commoners = generateCommoners(input.season, input.citySeed, commonerCount, input.playerDojos ?? []);
    const toEntrant = (p: ContestPlayerEntry, side: ContestSide): ContestEntrant => ({ id: p.id, name: p.name, side, stats: { ...p.stats } });
    // 參賽者順序固定：玩家、NPC、素人
    let entrants: ContestEntrant[] = [
        ...input.players.map((p) => toEntrant(p, 'player')),
        ...input.npcs.map((p) => toEntrant(p, 'npc')),
        ...commoners,
    ];
    const stageRecords: StageRecord[] = [];

    // 初賽
    const prelim = rankEntrants(entrants, relations);
    const prelimAdvanced = prelim.slice(0, CFG.prelimKeep).map((r) => r.id);
    stageRecords.push({ stage: 'prelim', scores: prelim.map((r) => ({ id: r.id, score: r.score })), advanced: prelimAdvanced });
    const prelimEliminated = prelim.slice(CFG.prelimKeep).map((r) => r.id);

    // 同門加持（複賽前）
    const sameFactionBoosts: { factionId: string; ids: string[] }[] = [];
    const byFaction = new Map<string, string[]>();
    for (const id of prelimAdvanced) {
        const e = entrants.find((x) => x.id === id);
        if (!e || e.side !== 'commoner' || !e.factionId) continue;
        byFaction.set(e.factionId, [...(byFaction.get(e.factionId) ?? []), id]);
    }
    const boostIds = new Set<string>();
    byFaction.forEach((ids, factionId) => {
        if (ids.length >= CFG.sameFactionBonus.minAdvance) {
            sameFactionBoosts.push({ factionId, ids });
            ids.forEach((id) => boostIds.add(id));
        }
    });
    entrants = entrants.map((e) => boostIds.has(e.id)
        ? { ...e, stats: { ...e.stats, popularity: clamp(e.stats.popularity + CFG.sameFactionBonus.popularity, 0, CFG.stat.cap) } }
        : e);

    // 複賽
    const advancedEntrants = entrants.filter((e) => prelimAdvanced.includes(e.id));
    const semi = rankEntrants(advancedEntrants, relations);
    let finalists = semi.slice(0, CFG.semiKeep).map((r) => r.id);
    let semiEliminated = semi.slice(CFG.semiKeep).map((r) => r.id);
    stageRecords.push({ stage: 'semi', scores: semi.map((r) => ({ id: r.id, score: r.score })), advanced: finalists });

    // 復活：複賽落選、人氣達門檻者，依綜合分加應援分排序，取前 N 名挑戰第 16 名
    const byId = new Map(entrants.map((e) => [e.id, e] as const));
    const reviveCandidates = semiEliminated
        .map((id) => byId.get(id) as ContestEntrant)
        .filter((e) => e.stats.popularity >= CFG.revive.minPopularity)
        .map((e) => ({ e, value: round2(scoreEntrant(e, relations) + (cheers[e.id] ?? 0)) }))
        .sort((a, b) => (b.value - a.value) || (a.e.id < b.e.id ? -1 : 1))
        .slice(0, CFG.revive.maxPerContest);
    const revived: RevivalRecord[] = [];
    for (const { e, value } of reviveCandidates) {
        const ranked = finalists
            .map((id) => ({ id, s: scoreEntrant(byId.get(id) as ContestEntrant, relations) }))
            .sort((a, b) => (a.s - b.s) || (a.id < b.id ? -1 : 1));
        const cutoff = ranked[0];
        const won = value > round2(cutoff.s);
        revived.push({ id: e.id, won, challengerValue: value, cutoffId: cutoff.id });
        if (won) {
            finalists = finalists.filter((id) => id !== cutoff.id).concat(e.id);
            semiEliminated = semiEliminated.filter((id) => id !== e.id).concat(cutoff.id);
        }
    }

    // 16 強保底：素人不足 minCommonersInFinal16 時，以落選素人替換 NPC（玩家與素人不被替換）
    const guaranteeSwaps: { inId: string; outId: string }[] = [];
    let guaranteeShortfall = 0;
    const commonerIn = (ids: readonly string[]): number => ids.filter((id) => byId.get(id)?.side === 'commoner').length;
    let need = CFG.minCommonersInFinal16 - commonerIn(finalists);
    if (need > 0) {
        const pool = semiEliminated
            .filter((id) => byId.get(id)?.side === 'commoner')
            .map((id) => ({ id, s: scoreEntrant(byId.get(id) as ContestEntrant, relations) }))
            .sort((a, b) => (b.s - a.s) || (a.id < b.id ? -1 : 1));
        for (const cand of pool) {
            if (need <= 0) break;
            const ranked = finalists
                .map((id) => ({ id, s: scoreEntrant(byId.get(id) as ContestEntrant, relations) }))
                .filter((x) => byId.get(x.id)?.side === 'npc')
                .sort((a, b) => (a.s - b.s) || (a.id < b.id ? -1 : 1));
            if (ranked.length === 0) break;
            const out = ranked[0].id;
            finalists = finalists.filter((id) => id !== out).concat(cand.id);
            semiEliminated = semiEliminated.filter((id) => id !== cand.id).concat(out);
            guaranteeSwaps.push({ inId: cand.id, outId: out });
            need--;
        }
        guaranteeShortfall = Math.max(0, need);
    }

    // 小動作：16 強中有敵對勢力素人時，依機率在決賽前發生一件
    const rng = makeRng(`${seed}:small`);
    const pendingSmallMoves: SmallMoveEvent[] = [];
    const hostileActors = finalists
        .map((id) => byId.get(id) as ContestEntrant)
        .filter((e) => relationOf(e, relations) === 'hostile');
    if (hostileActors.length > 0 && rng() < CFG.smallMove.chance) {
        const actor = pickOne(hostileActors, rng);
        const players = finalists.map((id) => byId.get(id) as ContestEntrant).filter((e) => e.side === 'player');
        const targetPool = players.length > 0 ? players : finalists.map((id) => byId.get(id) as ContestEntrant).filter((e) => e.id !== actor.id);
        const target = targetPool.length > 0 ? pickOne(targetPool, rng) : actor;
        const move = pickOne(CFG.smallMoves, rng);
        pendingSmallMoves.push({ id: `smallmove-${input.season}-0`, kind: move.id, actorId: actor.id, targetId: target.id, headlineKey: move.headlineKey, counterKey: move.counterKey });
    }

    return {
        season: input.season,
        seed,
        entrants,
        finalists,
        eliminated: [...prelimEliminated, ...semiEliminated],
        relations,
        cheers,
        stageRecords,
        sameFactionBoosts,
        revived,
        guaranteeSwaps,
        guaranteeShortfall,
        pendingSmallMoves,
    };
}

/** 階段二：決賽（含臨場波動與小動作結果）、8 強排名、獎勵、人脈池與好感。 */
export function finishBeautyContest(
    state: BeautyContestState,
    choices: Readonly<Record<string, SmallMoveChoice>> = {},
): BeautyContestResult {
    const byId = new Map(state.entrants.map((e) => [e.id, e] as const));
    const rng = makeRng(`${state.seed}:final`);
    const penalty: Record<string, number> = {};
    const smallMoveOutcomes: { eventId: string; choice: SmallMoveChoice }[] = [];
    for (const ev of state.pendingSmallMoves) {
        const choice: SmallMoveChoice = choices[ev.id] ?? 'ignore';
        smallMoveOutcomes.push({ eventId: ev.id, choice });
        if (choice === 'counter') penalty[ev.actorId] = (penalty[ev.actorId] ?? 0) - CFG.smallMove.counterPenalty;
        if (choice === 'ignore' && byId.get(ev.targetId)?.side === 'player') {
            penalty[ev.targetId] = (penalty[ev.targetId] ?? 0) - CFG.smallMove.playerPenalty;
        }
    }
    const finalScores: (StageScore & { talent: number })[] = state.finalists
        .map((id) => byId.get(id) as ContestEntrant)
        .map((e) => {
            const noise = (rng() * 2 - 1) * CFG.finalNoise;
            return { id: e.id, score: round2(scoreEntrant(e, state.relations) + noise + (penalty[e.id] ?? 0)), talent: e.stats.talent };
        })
        .sort(compareRank);
    const stageRecords = [...state.stageRecords, { stage: 'final' as const, scores: finalScores.map((r) => ({ id: r.id, score: r.score })), advanced: finalScores.slice(0, CFG.finalTopCount).map((r) => r.id) }];
    const finalOrder = finalScores.map((r) => ({ id: r.id, score: r.score }));
    const topEight = finalOrder.slice(0, CFG.finalTopCount).map((r) => r.id);
    const podium = topEight.slice(0, 3);

    const rewards: ContestReward[] = [];
    topEight.forEach((id, idx) => {
        const rank = idx + 1;
        const e = byId.get(id) as ContestEntrant;
        const tier = CFG.rewards.tiers.find((t) => t.rank === rank);
        const row = tier ?? { ...CFG.rewards.rankFourToEight, title: undefined, titleStat: undefined };
        const treasure = row.treasure ? pickOne(CFG.rewards.treasurePool, rng) : undefined;
        rewards.push({
            entrantId: id,
            side: e.side,
            rank,
            fame: row.fame,
            favor: row.favor,
            title: tier?.title,
            titleStat: tier?.titleStat,
            lingyu: row.lingyu,
            beautyTicket: row.beautyTicket,
            treasure,
        });
    });

    const network: NetworkEntry[] = [];
    const favorDelta: Record<string, number> = {};
    topEight.forEach((id, idx) => {
        const e = byId.get(id) as ContestEntrant;
        if (e.side !== 'commoner') return;
        network.push({
            id: e.id,
            name: e.name,
            origin: e.origin,
            factionId: e.factionId,
            factionName: e.factionName,
            potential: e.potential ?? CFG.potential.min,
            jade: e.jade != null,
            rank: idx + 1,
            season: state.season,
        });
        if (e.jade != null && e.factionId) {
            favorDelta[e.factionId] = (favorDelta[e.factionId] ?? 0) + CFG.jadeFavorBonus;
        }
    });
    const favorDeltas: { factionId: string; delta: number }[] = Object.keys(favorDelta).map((factionId) => ({ factionId, delta: favorDelta[factionId] }));

    return {
        season: state.season,
        seed: state.seed,
        stageRecords,
        finalOrder,
        podium,
        topEight,
        revived: state.revived,
        guaranteeSwaps: state.guaranteeSwaps,
        smallMoveOutcomes,
        rewards,
        network,
        factionFavorDeltas: favorDeltas,
    };
}

/** 存檔只寫種子與 8 強名單（PM 裁定）；讀回時只需要這些。 */
export interface BeautyContestSave {
    readonly version: 1;
    readonly season: number;
    readonly seed: string;
    readonly topEight: readonly NetworkEntry[];
}

export function toBeautyContestSave(result: BeautyContestResult): BeautyContestSave {
    return { version: 1, season: result.season, seed: result.seed, topEight: result.network };
}

/** 讀檔防呆：型別不對回傳 null，不拋例外。 */
export function readBeautyContestSave(raw: unknown): BeautyContestSave | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Partial<BeautyContestSave>;
    if (r.version !== 1 || typeof r.season !== 'number' || typeof r.seed !== 'string' || !Array.isArray(r.topEight)) return null;
    const ok = r.topEight.every((n) => n && typeof n.id === 'string' && typeof n.name === 'string' && typeof n.rank === 'number');
    return ok ? (r as BeautyContestSave) : null;
}

/** 玩家女將參賽時，該季被鎖住的行動（規格 §8A）。 */
export function lockedActionsForContestSeason(playerEntries: number): readonly string[] {
    return playerEntries > 0 ? BEAUTY_CONTEST_SEASON_LOCK : [];
}

export const BEAUTY_CONTEST_CONFIG = CFG;
