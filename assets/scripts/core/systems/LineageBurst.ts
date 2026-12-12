// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6A 學府三年傳承時程與傳承爆發（PROG-2-10463，provisional）
/**
 * LineageBurst — 學府傳承爆發擲骰與結算純邏輯（不依賴 cc）
 *
 * 規則要點：
 * - 爆發回合由 lineage-burst-config.json 的 burstRounds 決定（12/11 使用者裁定：第 10、28 回合各一次）；參與者為兩位傳承師（role teacher）與至多四位祖代（role grand）。
 * - 每位參與者獨立擲骰：p = clamp(base[role] + compatTotal × compatMul, pMin, pMax)；
 *   方針 risk 乘 pMul、odd 對鎖定傳承師乘 focusPMul（乘完再夾上限）。
 * - 每次觸發給屬性 +N（statMin～statMax）與一個提示（技能 60／奧義 40；無奧義者只給技能）。
 * - 方針 steady 保底至少 guaranteeHit 次觸發。
 * - 重擲：每次爆發最多一次，全程最多 maxTotal 次；兩次取佳。
 * - 累計觸發數 ≥ awakenNeed 即第二段甦醒；畢業保底見 resolveGraduationAwaken。
 * - 亂數以 deriveSeed＋mulberry32 衍生；擲骰用途字串含爆發回合與重擲序號，存讀檔結果相同。
 * - provisional：所有數值見 lineage-burst-config.json；取佳分數公式、odd 奧義偏向倍率為本卡暫定。
 * - 純邏輯不輸出文字，只輸出代碼；玩家可見字串走 i18n key。
 */
import burstConfigRaw from '../../../resources/data/lineage-burst-config.json';
import { deriveSeed, mulberry32Next } from '../mission/MissionRng';

export type BurstRole = 'teacher' | 'grand';
export type BurstHintKind = 'skill' | 'secret';
export type BurstPolicyId = 'steady' | 'risk' | 'odd';
export type BurstStatPick = 'low' | 'high' | 'any';

export interface BurstContributor {
    /** 來源 id（傳承師或祖代的 generalId） */
    sourceId: string;
    role: BurstRole;
    /** 該因子色對應屬性代碼 */
    attr: string;
    /** 第 9 章傳承相性總修正（會夾在 ±compatCap） */
    compatTotal: number;
    /** 來源是否有可學奧義（無則奧義提示改為技能提示） */
    hasSecret: boolean;
    /** odd 方針鎖定的那位傳承師 */
    focus?: boolean;
}

export interface BurstHit {
    sourceId: string;
    role: BurstRole;
    attr: string;
    stat: number;
    hint: BurstHintKind;
}

export interface BurstRollResult {
    round: number;
    policy: BurstPolicyId;
    hits: BurstHit[];
    totalStat: number;
}

export interface BurstPolicyDef {
    pMul?: number;
    focusPMul?: number;
    statPick?: BurstStatPick;
    guaranteeHit: number;
    hintBias?: BurstHintKind;
}

export interface BurstConfig {
    burstRounds: number[];
    base: { teacher: number; grand: number };
    compatMul: number;
    compatCap: number;
    pMin: number;
    pMax: number;
    reward: { statMin: number; statMax: number; skillHintWeight: number; secretHintWeight: number; oddSecretBiasMul: number };
    awakenNeed: number;
    graduationPity: { enabled: boolean; effectMul: number; reachBonusSec: number };
    policy: Record<BurstPolicyId, BurstPolicyDef>;
    reroll: { item: string; perBurst: number; maxTotal: number };
}

export interface BurstHistoryEntry {
    round: number;
    hits: BurstHit[];
    rerolled: boolean;
}

export interface BurstState {
    /** 已完成爆發的回合 */
    done: number[];
    /** 累計觸發數（兩次爆發相加） */
    triggered: number;
    /** 三年共已用重擲次數 */
    rerolls: number;
    history: BurstHistoryEntry[];
}

export interface BurstRoundInput {
    round: number;
    policy: BurstPolicyId;
    contributors: readonly BurstContributor[];
    /** 存檔種子 */
    saveSeed: number;
    /** 孩子識別鍵（generalId#incarnation） */
    childKey: string;
    /** 觸發機率外加百分點（出身天賦）；缺值為 0 */
    chanceBonusPct?: number;
}

export interface GraduationAwaken {
    reached: boolean;
    /** 是否給第二段（達標，或畢業保底開啟） */
    secondStage: boolean;
    effectMul: number;
    reachBonusSec: number;
}

export function loadLineageBurstConfig(raw: unknown): BurstConfig {
    const o = raw as Partial<BurstConfig> | null;
    if (!o || !Array.isArray(o.burstRounds) || !o.base || !o.reward || !o.policy || !o.reroll || !o.graduationPity) {
        throw new Error('lineage-burst-config: 欄位缺漏');
    }
    const nums: Array<[string, unknown]> = [
        ['base.teacher', o.base.teacher], ['base.grand', o.base.grand], ['compatMul', o.compatMul],
        ['compatCap', o.compatCap], ['pMin', o.pMin], ['pMax', o.pMax], ['awakenNeed', o.awakenNeed],
        ['reward.statMin', o.reward.statMin], ['reward.statMax', o.reward.statMax],
        ['reward.skillHintWeight', o.reward.skillHintWeight], ['reward.secretHintWeight', o.reward.secretHintWeight],
        ['reward.oddSecretBiasMul', o.reward.oddSecretBiasMul], ['reroll.maxTotal', o.reroll.maxTotal],
    ];
    for (const [name, v] of nums) {
        if (typeof v !== 'number' || Number.isNaN(v)) {
            throw new Error(`lineage-burst-config: ${name} 缺漏或非數字`);
        }
    }
    for (const id of ['steady', 'risk', 'odd'] as const) {
        const p = o.policy[id];
        if (!p || typeof p.guaranteeHit !== 'number') {
            throw new Error(`lineage-burst-config: policy.${id} 缺漏`);
        }
    }
    return o as BurstConfig;
}

const BURST_CONFIG_DEFAULT = (): BurstConfig => loadLineageBurstConfig(burstConfigRaw);

export function createBurstState(): BurstState {
    return { done: [], triggered: 0, rerolls: 0, history: [] };
}

export function isBurstRound(round: number, config: BurstConfig = BURST_CONFIG_DEFAULT()): boolean {
    return config.burstRounds.includes(round);
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, v));
}

/** 單一參與者的觸發機率（已含方針乘數與夾限） */
export function triggerChance(
    c: BurstContributor,
    policy: BurstPolicyId,
    config: BurstConfig = BURST_CONFIG_DEFAULT(),
    bonusPct = 0,
): number {
    const compat = clamp(c.compatTotal, -config.compatCap, config.compatCap);
    let p = config.base[c.role] + compat * config.compatMul;
    const def = config.policy[policy];
    if (policy === 'risk' && def.pMul !== undefined) {
        p *= def.pMul;
    }
    if (policy === 'odd' && c.focus && def.focusPMul !== undefined) {
        p *= def.focusPMul;
    }
    // 出身天賦等外加的機率加成（百分點），仍受 pMin／pMax 夾住
    if (Number.isFinite(bonusPct) && bonusPct > 0) p += bonusPct / 100;
    return clamp(p, config.pMin, config.pMax);
}

function statRange(pick: BurstStatPick, config: BurstConfig): [number, number] {
    const lo = config.reward.statMin;
    const hi = config.reward.statMax;
    const mid = Math.floor((lo + hi) / 2);
    if (pick === 'low') return [lo, mid];
    if (pick === 'high') return [mid, hi];
    return [lo, hi];
}

function drawStat(rng: () => number, pick: BurstStatPick, config: BurstConfig): number {
    const [lo, hi] = statRange(pick, config);
    return lo + Math.floor(rng() * (hi - lo + 1));
}

function drawHint(rng: () => number, c: BurstContributor, policy: BurstPolicyId, config: BurstConfig): BurstHintKind {
    if (!c.hasSecret) return 'skill';
    let secretW = config.reward.secretHintWeight;
    if (policy === 'odd' && config.policy.odd.hintBias === 'secret') {
        secretW *= config.reward.oddSecretBiasMul;
    }
    const total = config.reward.skillHintWeight + secretW;
    return rng() * total < secretW ? 'secret' : 'skill';
}

/**
 * 單次爆發擲骰（純函式）。rng 回傳 [0,1)，由呼叫端注入（測試可固定序列）。
 */
export function rollBurst(
    input: Omit<BurstRoundInput, 'saveSeed' | 'childKey'>,
    rng: () => number,
    config: BurstConfig = BURST_CONFIG_DEFAULT(),
): BurstRollResult {
    const def = config.policy[input.policy];
    const statPick: BurstStatPick = def.statPick ?? 'any';
    const hitSet = new Set<number>();
    const hits: BurstHit[] = [];

    const makeHit = (idx: number): BurstHit => {
        const c = input.contributors[idx];
        const stat = drawStat(rng, statPick, config);
        const hint = drawHint(rng, c, input.policy, config);
        return { sourceId: c.sourceId, role: c.role, attr: c.attr, stat, hint };
    };

    input.contributors.forEach((c, idx) => {
        const p = triggerChance(c, input.policy, config, input.chanceBonusPct);
        if (rng() < p) {
            hitSet.add(idx);
            hits.push(makeHit(idx));
        }
    });

    // 保底：依機率高低補足至 guaranteeHit
    while (hits.length < def.guaranteeHit && hitSet.size < input.contributors.length) {
        let bestIdx = -1;
        let bestP = -1;
        input.contributors.forEach((c, idx) => {
            if (hitSet.has(idx)) return;
            const p = triggerChance(c, input.policy, config, input.chanceBonusPct);
            if (p > bestP) {
                bestP = p;
                bestIdx = idx;
            }
        });
        hitSet.add(bestIdx);
        hits.push(makeHit(bestIdx));
    }

    const totalStat = hits.reduce((sum, h) => sum + h.stat, 0);
    return { round: input.round, policy: input.policy, hits, totalStat };
}

/** 兩次擲骰取佳：分數 = 屬性總和 + 觸發數 × 5（provisional） */
export function pickBetterRoll(a: BurstRollResult, b: BurstRollResult): BurstRollResult {
    const score = (r: BurstRollResult): number => r.totalStat + r.hits.length * 5;
    return score(b) > score(a) ? b : a;
}

export function makeBurstRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        const r = mulberry32Next(s);
        s = r.seed;
        return r.value;
    };
}

/**
 * 結算一次開春爆發（回傳新 state，不修改傳入物件）。
 * - 回合須在 burstRounds 內且未爆發過，否則丟錯。
 * - useReroll：消耗一次重擲（受 maxTotal 限制），結果取佳。
 */
export function applyBurstRound(
    state: BurstState,
    input: BurstRoundInput,
    useReroll: boolean,
    config: BurstConfig = BURST_CONFIG_DEFAULT(),
): { state: BurstState; result: BurstRollResult; rerolled: boolean } {
    if (!isBurstRound(input.round, config)) {
        throw new Error(`lineage-burst: 回合 ${input.round} 不是爆發回合`);
    }
    if (state.done.includes(input.round)) {
        throw new Error(`lineage-burst: 回合 ${input.round} 已爆發過`);
    }
    if (useReroll && state.rerolls >= config.reroll.maxTotal) {
        throw new Error('lineage-burst: 重擲次數已用完');
    }

    const roll = (seq: number): BurstRollResult => rollBurst(
        input,
        makeBurstRng(deriveSeed(input.saveSeed, input.childKey, `burst#${input.round}#${seq}`)),
        config,
    );
    const first = roll(0);
    const result = useReroll ? pickBetterRoll(first, roll(1)) : first;
    const hitCount = result.hits.length;

    return {
        state: {
            done: [...state.done, input.round],
            triggered: state.triggered + hitCount,
            rerolls: state.rerolls + (useReroll ? 1 : 0),
            history: [...state.history, { round: input.round, hits: result.hits, rerolled: useReroll }],
        },
        result,
        rerolled: useReroll,
    };
}

/** 第二段甦醒：累計觸發數達標 */
export function isSecondAwakened(state: BurstState, config: BurstConfig = BURST_CONFIG_DEFAULT()): boolean {
    return state.triggered >= config.awakenNeed;
}

/** 首年孤兒保護：爆發累計不足時補足至達標（回傳新 state） */
export function applyOrphanTopUp(state: BurstState, config: BurstConfig = BURST_CONFIG_DEFAULT()): BurstState {
    if (state.triggered >= config.awakenNeed) return state;
    return { ...state, triggered: config.awakenNeed };
}

/**
 * 畢業結算：未達標仍給完整第二段（effectMul 1.0），達標者另得 reachBonusSec 幻影加秒。
 * graduationPity.enabled 為 false 時，未達標不給第二段。
 */
export function resolveGraduationAwaken(state: BurstState, config: BurstConfig = BURST_CONFIG_DEFAULT()): GraduationAwaken {
    const reached = isSecondAwakened(state, config);
    const pity = config.graduationPity;
    const secondStage = reached || pity.enabled;
    return {
        reached,
        secondStage,
        effectMul: secondStage ? (reached ? 1 : pity.effectMul) : 0,
        reachBonusSec: reached ? pity.reachBonusSec : 0,
    };
}
