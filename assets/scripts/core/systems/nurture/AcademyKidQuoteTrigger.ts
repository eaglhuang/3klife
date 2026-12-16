// @spec-source → 學府怪答案與童言圖鑑規格書.md (doc_spec_1500)；童言圖鑑 COL（PROG-2-11602）；觸發點 A13
/**
 * AcademyKidQuoteTrigger — 童言觸發（純函式，不依賴 cc）。
 *
 * - 輸入本回合事件結果（訓練失敗／外出／考試；沒有事件傳 null）加上學生個性，
 *   算出這回合解鎖一句童言的機率 P，再以確定性種子擲骰（讀檔不重抽）。
 * - 擲中後，從「至少還有一位擁有者沒收錄」的條目中，依個性的分類權重選出一句。
 * - 同一句不重複收錄：已解鎖者由 planWhimsyUnlockWrites 略過（冪等）；池子裡已全部收錄則不觸發。
 * - 收錄交給呼叫端：可傳入 collect 回呼，逐筆交給 CollectionCommands 的 collection.unlock；本函式本身不改狀態。
 * - 機率與分類權重來自 assets/resources/data/academy-kid-quote-trigger.json（建議值，待 PM 校準）。
 *   格式不對一律 fail-fast（丟錯），不退回預設。
 */
import { DeterministicRngSession, deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { planWhimsyUnlockWrites, type WhimsyUnlockWrite } from '../../../shared/collection/AcademyWhimsyCollection';
import type { CollectionDefV1, CollectionStateV1 } from '../../../shared/collection/CollectionRules';
import type { GeneralPersonalityType } from '../../models/GeneralUnit';

export const ACADEMY_KID_QUOTE_TRIGGER_JSON = 'data/academy-kid-quote-trigger';

/** 會觸發童言的回合事件結果 */
export type KidQuoteEvent = 'trainingFail' | 'outing' | 'exam';

const EVENT_KEYS: readonly KidQuoteEvent[] = ['trainingFail', 'outing', 'exam'];
const PERSONALITY_KEYS: readonly GeneralPersonalityType[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

export interface AcademyKidQuoteTriggerConfig {
    schemaVersion: 1;
    pMin: number;
    pMax: number;
    baseChance: Record<KidQuoteEvent, number>;
    personalityMultiplier: Record<GeneralPersonalityType, number>;
    categoryWeight: Record<GeneralPersonalityType, Record<string, number>>;
}

/** 候選童言條目的最小欄位（id＋分類），對應 academy-whimsy-config.json 的 entries */
export interface KidQuoteCandidate {
    id: string;
    category: string;
}

export interface KidQuoteRoundInput {
    /** 本回合事件結果；沒有事件傳 null（不觸發） */
    event: KidQuoteEvent | null;
    personality: GeneralPersonalityType;
    worldSeed: string;
    childId: string;
    incarnation: number;
    round: number;
    /** 解鎖對象：孩子的父母與兩位傳承師（同 whimsyCollectionOwners） */
    owners: readonly string[];
}

export interface KidQuoteTriggerResult {
    /** 本回合觸發機率（已夾在 pMin～pMax 內；無事件為 0） */
    p: number;
    triggered: boolean;
    entryId: string | null;
    /** 本回合要寫入 COL 的解鎖項（未觸發或全已收錄時為空陣列） */
    writes: WhimsyUnlockWrite[];
}

// ───────────────────────── 設定載入（fail-fast） ─────────────────────────

function fail(path: string, why: string): never {
    throw new Error(`academy-kid-quote-trigger: ${path} ${why}`);
}
function obj(v: unknown, path: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, '必須是物件');
    return v as Record<string, unknown>;
}
function prob(v: unknown, path: string): number {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) fail(path, `必須是 0～1 的數字，收到 ${String(v)}`);
    return v;
}
function nonNegInt(v: unknown, path: string): number {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) fail(path, `必須是 0 以上的整數，收到 ${String(v)}`);
    return v;
}

/** 檢查並整理設定；任何缺漏或型別錯誤都丟錯。 */
export function normalizeKidQuoteTriggerConfig(raw: unknown): AcademyKidQuoteTriggerConfig {
    const r = obj(raw, '根');
    if (r.schemaVersion !== 1) fail('schemaVersion', '必須是 1');
    const pMin = prob(r.pMin, 'pMin');
    const pMax = prob(r.pMax, 'pMax');
    if (pMin > pMax) fail('pMin/pMax', 'pMin 不可大於 pMax');

    const baseRaw = obj(r.baseChance, 'baseChance');
    const baseChance = {} as Record<KidQuoteEvent, number>;
    for (const k of EVENT_KEYS) baseChance[k] = prob(baseRaw[k], `baseChance.${k}`);

    const multRaw = obj(r.personalityMultiplier, 'personalityMultiplier');
    const personalityMultiplier = {} as Record<GeneralPersonalityType, number>;
    for (const p of PERSONALITY_KEYS) {
        const v = multRaw[p];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(`personalityMultiplier.${p}`, '必須是 0 以上的數字');
        personalityMultiplier[p] = v;
    }

    const wRaw = obj(r.categoryWeight, 'categoryWeight');
    const categoryWeight = {} as Record<GeneralPersonalityType, Record<string, number>>;
    for (const p of PERSONALITY_KEYS) {
        const row = obj(wRaw[p], `categoryWeight.${p}`);
        const out: Record<string, number> = {};
        for (const cat of Object.keys(row)) out[cat] = nonNegInt(row[cat], `categoryWeight.${p}.${cat}`);
        categoryWeight[p] = out;
    }

    return { schemaVersion: 1, pMin, pMax, baseChance, personalityMultiplier, categoryWeight };
}

// ───────────────────────── 機率 ─────────────────────────

/** P = clamp(baseChance[事件] × personalityMultiplier[個性], pMin, pMax)；沒有事件為 0。 */
export function computeKidQuoteChance(
    event: KidQuoteEvent | null,
    personality: GeneralPersonalityType,
    cfg: AcademyKidQuoteTriggerConfig,
): number {
    if (event === null) return 0;
    const raw = cfg.baseChance[event] * cfg.personalityMultiplier[personality];
    return Math.min(cfg.pMax, Math.max(cfg.pMin, raw));
}

// ───────────────────────── 觸發與收錄 ─────────────────────────

/**
 * 回合結算時呼叫一次。
 * - 擲骰種子＝deriveRngSeed(worldSeed, 'kidQuote', childId, incarnation, round)，同一組輸入永遠同一結果。
 * - collect 若提供，會對每一筆解鎖項呼叫一次（呼叫端接 CollectionCommands 的 collection.unlock）。
 */
export function rollKidQuoteTrigger(
    input: KidQuoteRoundInput,
    state: CollectionStateV1,
    def: CollectionDefV1,
    candidates: readonly KidQuoteCandidate[],
    cfg: AcademyKidQuoteTriggerConfig,
    collect?: (write: WhimsyUnlockWrite) => void,
): KidQuoteTriggerResult {
    const p = computeKidQuoteChance(input.event, input.personality, cfg);
    const none: KidQuoteTriggerResult = { p, triggered: false, entryId: null, writes: [] };
    if (p <= 0) return none;

    const rng = new DeterministicRngSession(
        deriveRngSeed(input.worldSeed, 'kidQuote', input.childId, input.incarnation, input.round),
    );
    if (!rng.chance(Math.round(p * 1000), 1000, 'kid-quote-trigger')) return none;

    // 候選：至少還有一位擁有者沒收錄的條目（已全部收錄者不再出現，避免重複）
    const pool = candidates
        .map((c) => ({ candidate: c, writes: planWhimsyUnlockWrites(state, def, c.id, input.owners) }))
        .filter((x) => x.writes.length > 0);
    if (pool.length === 0) return none;

    const weights = cfg.categoryWeight[input.personality];
    const w = pool.map((x) => weights[x.candidate.category] ?? 0);
    let total = w.reduce((a, b) => a + b, 0);
    // 個性對這些分類都沒權重時退回均等抽
    const useWeights = total > 0;
    if (!useWeights) total = pool.length;
    let ticket = rng.nextInt(total, 'kid-quote-pick');
    let picked = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
        const step = useWeights ? w[i] : 1;
        if (ticket < step) {
            picked = pool[i];
            break;
        }
        ticket -= step;
    }

    if (collect) picked.writes.forEach((write) => collect(write));
    return { p, triggered: true, entryId: picked.candidate.id, writes: picked.writes };
}
