// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §9 一鍵最佳陣容、§10 候選與不可出戰原因；實作卡 PROG-2-11468（A 候選＋C 演算法）
/**
 * 出征編制：候選清單（含不可出戰原因）與一鍵最佳陣容（純邏輯，無 UI、無 cc 依賴）。
 *
 * 本模組只做決定，不寫入存檔、不接畫面。候選資格沿用 BattleRoster.checkDeployable（呼叫端先算好放進 deployCheck）。
 *
 * 一鍵最佳陣容規則（決定論：同輸入同輸出，不用亂數）：
 *   1. 敵方主力兵種：敵方兵種占比 ≥ counter.mainShareThreshold 者。
 *   2. 剋制分 counterScore(g)：
 *      - g 的可帶兵種中，剋制某敵方主力兵種者，每種敵方主力 +unitWeight × 該兵種占比（同一敵方兵種只計一次）；
 *      - g 的技能標籤命中敵將技能標籤，+skillWeight（每人一次）。
 *   3. 兩階段選擇（主將）：
 *      - 階段 A：counterScore > 0 者先排，同為剋制者比綜合戰力；
 *      - 階段 B：階段 A 無人時，全部可出戰者比綜合戰力（commander: LEA×w＋STR×w）。
 *   4. 玩家鎖定主將（lockedCommanderId）若可出戰則直接採用，不再排序；不可出戰時標記 LOCKED_COMMANDER_UNAVAILABLE 並改走一般排序。
 *   5. 參謀官／後勤官沿用權重公式，不看剋制；同血統者排除（換次佳，不整個清空）。
 *   6. 卡組（虎符）：候選為玩家實際持有；先補剋制敵方主力兵種者，再補不重複兵種與稀有度。
 *   7. 同分打破：新入名冊較新者（enrollSeq 較大）→ 武將 id 字典序。新將不加分也不排除，只在同分時優先。
 *   8. 結果一定通過本模組的結構檢查（角色互斥、同血統、皆可出戰）；不通過時 ok=false 且不回傳半套陣容，由呼叫端保留玩家原編制。
 *
 * 數值放在 assets/resources/data/prebattle-recommend-weights.json（parsePreBattleWeights 驗證）。
 * 剋制表以參數注入（呼叫端傳 TROOP_COUNTER_MAP），本模組不另造剋制表。
 */
import type { DeployBlockReason, DeployCheck } from "./BattleRoster";
import { PREBATTLE_REASON_KEYS, type PreBattleCommanderCandidate, type PreBattleCounterWeights, type PreBattleTallyCandidate, type PreBattleWeights } from "./PreBattleRecommend";

/** 不可出戰原因 → 文案 key（§10.2；四語系檔需含這些 key）。 */
export const SORTIE_BLOCK_REASON_KEYS: Readonly<Record<DeployBlockReason, string>> = {
    'low-vitality': 'sortie.block.lowVitality',
    occupied: 'sortie.block.occupied',
    'on-hall-mission': 'sortie.block.onHallMission',
    'in-nurture': 'sortie.block.inNurture',
    underage: 'sortie.block.underage',
    'not-graduated': 'sortie.block.notGraduated',
    captive: 'sortie.block.captive',
    'retired-mentor': 'sortie.block.retiredMentor',
    abducted: 'sortie.block.abducted',
    instructor: 'sortie.block.instructor',
    dead: 'sortie.block.dead',
};

/** 多個原因同時成立時，格上顯示「最容易解決」的一項（陣列順序即優先序，§10.2）。 */
export const SORTIE_BLOCK_EASE_ORDER: readonly DeployBlockReason[] = [
    // 年齡不到時，補精力、等任務都沒用，先講年齡
    'underage',
    'low-vitality',
    'occupied',
    'on-hall-mission',
    'in-nurture',
    'not-graduated',
    'captive',
    'abducted',
    'instructor',
    'retired-mentor',
    'dead',
];

/** 候選武將（呼叫端由 GeneralConfig 與名冊狀態組成；本模組不碰 GeneralConfig）。 */
export interface SortieRosterRecord extends PreBattleCommanderCandidate {
    /** 名冊入列序號，越大越新；缺省視為 0 */
    enrollSeq?: number;
    /** 可帶兵種（持有虎符的兵種，或兵種適性 ≥ B） */
    units: readonly string[];
    /** 專屬技能／奧義的技能標籤 */
    skillTags: readonly string[];
    /** 剛獲得（NEW）的武將；不加分、不排除，只在同分時與顯示用 */
    isNew: boolean;
    /** BattleRoster.checkDeployable 的結果 */
    deployCheck: DeployCheck;
}

export interface SortieRosterViewEntry {
    id: string;
    eligible: boolean;
    isNew: boolean;
    /** 全部不可出戰原因（已排除 dead 之外的全部原因） */
    reasons: DeployBlockReason[];
    /** 格上顯示的原因（最容易解決的一項）；可出戰時為 null */
    primaryReason: DeployBlockReason | null;
    /** primaryReason 對應的文案 key；可出戰時為 null */
    primaryReasonKey: string | null;
}

function compareEnrollThenId(a: { enrollSeq?: number; id: string }, b: { enrollSeq?: number; id: string }): number {
    const seqA = a.enrollSeq ?? 0;
    const seqB = b.enrollSeq ?? 0;
    if (seqB !== seqA) return seqB - seqA;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function easiestReason(reasons: readonly DeployBlockReason[]): DeployBlockReason | null {
    for (const r of SORTIE_BLOCK_EASE_ORDER) {
        if (reasons.includes(r)) return r;
    }
    return reasons[0] ?? null;
}

/**
 * 底列／候選清單的顯示資料（§10.2、§10.3）。
 * 排序：可出戰 NEW → 可出戰其餘 → 不可出戰 NEW → 不可出戰其餘；同區依入列序號新者在前、再依 id。
 * 'dead' 不列入（名冊不留死亡者，僅診斷用）。
 */
export function buildSortieRosterView(records: readonly SortieRosterRecord[]): SortieRosterViewEntry[] {
    const rows = records
        .filter((r) => !r.deployCheck.reasons.includes('dead'))
        .map((r) => {
            const eligible = r.deployCheck.eligible;
            const primary = eligible ? null : easiestReason(r.deployCheck.reasons);
            return {
                record: r,
                group: eligible ? (r.isNew ? 0 : 1) : r.isNew ? 2 : 3,
                entry: {
                    id: r.id,
                    eligible,
                    isNew: r.isNew,
                    reasons: [...r.deployCheck.reasons],
                    primaryReason: primary,
                    primaryReasonKey: primary ? SORTIE_BLOCK_REASON_KEYS[primary] : null,
                } satisfies SortieRosterViewEntry,
            };
        });
    rows.sort((a, b) => a.group - b.group || compareEnrollThenId(a.record, b.record));
    return rows.map((row) => row.entry);
}

/** 敵方特徵（由戰場關卡資料算出；本模組只讀） */
export interface SortieEnemyProfile {
    /** 敵方各兵種占比，0～1 */
    unitShare: Readonly<Partial<Record<string, number>>>;
    /** 敵將的技能標籤 */
    skillTags: readonly string[];
}

/** 剋制表：key 剋 value（與 TROOP_COUNTER_MAP 同形狀，由呼叫端注入）。 */
export type SortieCounterTable = Readonly<Partial<Record<string, string>>>;

export interface SortieCounterBreakdown {
    unitPart: number;
    skillPart: number;
    /** unitPart + skillPart */
    total: number;
    /** 本候選剋制到的敵方主力兵種（排序後） */
    mainTargets: string[];
}

interface EnemyContext {
    share: Readonly<Partial<Record<string, number>>>;
    skillTags: ReadonlySet<string>;
    mainTypes: ReadonlySet<string>;
    table: SortieCounterTable;
}

function buildEnemyContext(enemy: SortieEnemyProfile, table: SortieCounterTable, weights: PreBattleCounterWeights): EnemyContext {
    const mainTypes = new Set<string>();
    for (const [unitType, share] of Object.entries(enemy.unitShare)) {
        if (typeof share === 'number' && Number.isFinite(share) && share >= weights.mainShareThreshold) mainTypes.add(unitType);
    }
    return { share: enemy.unitShare, skillTags: new Set(enemy.skillTags), mainTypes, table };
}

/** 此兵種剋制的敵方主力兵種（無則 undefined）。 */
function counterTargetOf(unitType: string, ctx: EnemyContext): string | undefined {
    const target = ctx.table[unitType];
    return target !== undefined && ctx.mainTypes.has(target) ? target : undefined;
}

function computeCounter(units: readonly string[], skillTags: readonly string[], ctx: EnemyContext, weights: PreBattleCounterWeights): SortieCounterBreakdown {
    const targets = new Set<string>();
    for (const unit of units) {
        const target = counterTargetOf(unit, ctx);
        if (target !== undefined) targets.add(target);
    }
    const mainTargets = Array.from(targets).sort();
    let unitPart = 0;
    for (const target of mainTargets) unitPart += weights.unitWeight * (ctx.share[target] ?? 0);
    const skillHit = skillTags.some((tag) => ctx.skillTags.has(tag));
    const skillPart = skillHit ? weights.skillWeight : 0;
    return { unitPart, skillPart, total: unitPart + skillPart, mainTargets };
}

/** 單一候選的剋制分拆解（供測試與理由文案使用）。 */
export function computeSortieCounterScore(
    record: Pick<SortieRosterRecord, 'units' | 'skillTags'>,
    enemy: SortieEnemyProfile,
    table: SortieCounterTable,
    weights: PreBattleCounterWeights,
): SortieCounterBreakdown {
    return computeCounter(record.units, record.skillTags, buildEnemyContext(enemy, table, weights), weights);
}

export type SortieLineupIssue =
    | 'NO_COMMANDER'
    | 'NO_STRATEGIST'
    | 'NO_DEPUTY'
    | 'TALLY_SHORTAGE'
    | 'LOCKED_COMMANDER_UNAVAILABLE'
    | 'INVALID_LINEUP';

export interface SortieLineupPick {
    id: string;
    score: number;
    counterScore: number;
    reasonKey: string;
}

export interface SortieLineupTallyPick {
    cardId: string;
    unitType: string;
    score: number;
    /** 是否為剋制敵方主力兵種的虎符 */
    counter: boolean;
    reasonKey: string;
}

export interface SortieNewNotPicked {
    id: string;
    /** 'no-counter'：無可剋制；'power'：有剋制但戰力不及 */
    reason: 'no-counter' | 'power';
}

export interface SortieLineupInput {
    roster: readonly SortieRosterRecord[];
    /** 玩家持有的虎符（不是全目錄） */
    tallies: readonly PreBattleTallyCandidate[];
    enemy: SortieEnemyProfile;
    counterTable: SortieCounterTable;
    /** 玩家鎖定的主將（§7.3）；不是關卡指定的 playerGeneralId */
    lockedCommanderId?: string;
    /** 教學戰等覆寫（沿用權重檔的 encounterOverrides 語意） */
    override?: { skipStrategist?: boolean; skipDeputy?: boolean };
}

export interface SortieLineupResult {
    /** 結果可套用（主將存在且通過結構檢查）；false 時三個 pick 皆為 null，呼叫端保留原編制 */
    ok: boolean;
    commander: SortieLineupPick | null;
    strategist: SortieLineupPick | null;
    deputy: SortieLineupPick | null;
    tallyCards: SortieLineupTallyPick[];
    tallyShortfall: number;
    /** 可出戰的新將沒被選上的原因（結果面板一行說明用） */
    newNotPicked: SortieNewNotPicked[];
    issues: SortieLineupIssue[];
}

function commanderPower(g: PreBattleCommanderCandidate, w: PreBattleWeights): number {
    return g.lea * w.commander.lea + g.str * w.commander.str;
}

function strategistPower(g: PreBattleCommanderCandidate, w: PreBattleWeights): number {
    return g.int * w.strategist.int + g.pol * w.strategist.pol;
}

function deputyPower(g: PreBattleCommanderCandidate, w: PreBattleWeights): number {
    return g.lea * w.deputy.lea + g.pol * w.deputy.pol;
}

/** 分數高到低；同分→新入名冊較新者→id 小到大。 */
function rankByScore<T extends { id: string; enrollSeq?: number }>(items: readonly T[], score: (t: T) => number): T[] {
    return [...items].sort((a, b) => score(b) - score(a) || compareEnrollThenId(a, b));
}

function canUse(record: SortieRosterRecord, usedIds: ReadonlySet<string>, usedBloodlines: ReadonlySet<string>): boolean {
    if (usedIds.has(record.id)) return false;
    return !record.bloodlineId || !usedBloodlines.has(record.bloodlineId);
}

function commanderReasonKey(breakdown: SortieCounterBreakdown): string {
    if (breakdown.unitPart > 0) return PREBATTLE_REASON_KEYS.counterUnit;
    if (breakdown.skillPart > 0) return PREBATTLE_REASON_KEYS.counterSkill;
    return PREBATTLE_REASON_KEYS.fallbackPower;
}

function validateLineup(picks: readonly (SortieRosterRecord | null)[]): boolean {
    const present = picks.filter((p): p is SortieRosterRecord => p !== null);
    const ids = new Set<string>();
    const bloodlines = new Set<string>();
    for (const p of present) {
        if (!p.deployCheck.eligible) return false;
        if (ids.has(p.id)) return false;
        ids.add(p.id);
        if (p.bloodlineId) {
            if (bloodlines.has(p.bloodlineId)) return false;
            bloodlines.add(p.bloodlineId);
        }
    }
    return true;
}

/** 一鍵最佳陣容（決定論，不改入參）。 */
export function buildBestSortieLineup(input: SortieLineupInput, weights: PreBattleWeights): SortieLineupResult {
    const issues: SortieLineupIssue[] = [];
    const eligible = input.roster.filter((r) => r.deployCheck.eligible);
    const ctx = buildEnemyContext(input.enemy, input.counterTable, weights.counter);
    const breakdownOf = new Map<string, SortieCounterBreakdown>();
    for (const r of eligible) breakdownOf.set(r.id, computeCounter(r.units, r.skillTags, ctx, weights.counter));
    const counterOf = (r: SortieRosterRecord): number => breakdownOf.get(r.id)?.total ?? 0;

    const usedIds = new Set<string>();
    const usedBloodlines = new Set<string>();
    const take = (r: SortieRosterRecord): void => {
        usedIds.add(r.id);
        if (r.bloodlineId) usedBloodlines.add(r.bloodlineId);
    };

    // 1) 主將
    let commander: SortieLineupPick | null = null;
    let commanderRecord: SortieRosterRecord | null = null;
    if (input.lockedCommanderId !== undefined) {
        const locked = eligible.find((r) => r.id === input.lockedCommanderId);
        if (locked) {
            commanderRecord = locked;
            commander = { id: locked.id, score: commanderPower(locked, weights), counterScore: counterOf(locked), reasonKey: PREBATTLE_REASON_KEYS.commanderEncounterFixed };
        } else {
            issues.push('LOCKED_COMMANDER_UNAVAILABLE');
        }
    }
    if (!commanderRecord) {
        const pool = eligible.filter((r) => canUse(r, usedIds, usedBloodlines));
        const phaseA = rankByScore(
            pool.filter((r) => counterOf(r) > 0),
            (r) => commanderPower(r, weights),
        );
        const ranked = phaseA.length > 0 ? phaseA : rankByScore(pool, (r) => commanderPower(r, weights));
        const top = ranked[0];
        if (top) {
            commanderRecord = top;
            const breakdown = breakdownOf.get(top.id) ?? computeCounter([], [], ctx, weights.counter);
            commander = { id: top.id, score: commanderPower(top, weights), counterScore: breakdown.total, reasonKey: commanderReasonKey(breakdown) };
        } else {
            issues.push('NO_COMMANDER');
        }
    }
    if (commanderRecord) take(commanderRecord);

    // 2) 參謀官
    let strategistRecord: SortieRosterRecord | null = null;
    let strategist: SortieLineupPick | null = null;
    if (!input.override?.skipStrategist) {
        const pool = eligible.filter((r) => canUse(r, usedIds, usedBloodlines));
        const top = rankByScore(pool, (r) => strategistPower(r, weights))[0];
        if (top) {
            strategistRecord = top;
            strategist = { id: top.id, score: strategistPower(top, weights), counterScore: counterOf(top), reasonKey: PREBATTLE_REASON_KEYS.strategistIntPol };
            take(top);
        } else {
            issues.push('NO_STRATEGIST');
        }
    }

    // 3) 後勤官
    let deputyRecord: SortieRosterRecord | null = null;
    let deputy: SortieLineupPick | null = null;
    if (!input.override?.skipDeputy) {
        const pool = eligible.filter((r) => canUse(r, usedIds, usedBloodlines));
        const top = rankByScore(pool, (r) => deputyPower(r, weights))[0];
        if (top) {
            deputyRecord = top;
            deputy = { id: top.id, score: deputyPower(top, weights), counterScore: counterOf(top), reasonKey: PREBATTLE_REASON_KEYS.deputyLeaPol };
            take(top);
        } else {
            issues.push('NO_DEPUTY');
        }
    }

    // 4) 虎符卡組：先補剋制主力兵種者，再補不重複兵種與稀有度
    const tallyPool = Array.from(new Map(input.tallies.filter((t) => !t.pendingEffect).map((t) => [t.cardId, t] as const)).values()).sort((a, b) => (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0));
    const tallyCards: SortieLineupTallyPick[] = [];
    const usedTypes = new Set<string>();
    const remaining = [...tallyPool];
    const deckSize = weights.tally.deckSize;
    while (tallyCards.length < deckSize && remaining.length > 0) {
        const counterIdx = remaining.map((t, i) => (counterTargetOf(t.unitType, ctx) !== undefined ? i : -1)).filter((i) => i >= 0);
        const indices = counterIdx.length > 0 ? counterIdx : remaining.map((_, i) => i);
        let bestIndex = -1;
        let bestScore = -Infinity;
        for (const i of indices) {
            const t = remaining[i];
            const score = (weights.tally.rarityScore[t.rarity] ?? 0) + (usedTypes.has(t.unitType) ? 0 : weights.tally.newUnitTypeBonus);
            if (score > bestScore) {
                bestScore = score;
                bestIndex = i;
            }
        }
        const chosen = remaining.splice(bestIndex, 1)[0];
        usedTypes.add(chosen.unitType);
        const counter = counterTargetOf(chosen.unitType, ctx) !== undefined;
        tallyCards.push({
            cardId: chosen.cardId,
            unitType: chosen.unitType,
            score: bestScore,
            counter,
            reasonKey: counter ? PREBATTLE_REASON_KEYS.counterUnit : PREBATTLE_REASON_KEYS.tallyRarityDiversity,
        });
    }
    const tallyShortfall = deckSize - tallyCards.length;
    if (tallyShortfall > 0) issues.push('TALLY_SHORTAGE');

    // 5) 結構檢查：不通過則不產生半套陣容
    const picked = [commanderRecord, strategistRecord, deputyRecord];
    if (commanderRecord === null || !validateLineup(picked)) {
        if (commanderRecord !== null) issues.push('INVALID_LINEUP');
        return { ok: false, commander: null, strategist: null, deputy: null, tallyCards: [], tallyShortfall: deckSize, newNotPicked: [], issues };
    }

    const pickedIds = new Set(picked.filter((p): p is SortieRosterRecord => p !== null).map((p) => p.id));
    const newNotPicked: SortieNewNotPicked[] = eligible
        .filter((r) => r.isNew && !pickedIds.has(r.id))
        .sort((a, b) => compareEnrollThenId(a, b))
        .map((r) => ({ id: r.id, reason: counterOf(r) > 0 ? 'power' : 'no-counter' }));

    return { ok: true, commander, strategist, deputy, tallyCards, tallyShortfall, newNotPicked, issues };
}
