// @spec-source → 學府培育季末買戰法（flow 總覽 36 號：主修相關戰法本季打折、本季小結，PM 提案，待校準）
/**
 * AcademySkillBuyEntry — 季末買戰法的畫面資料補充（純邏輯，不依賴 cc，不接畫面）。
 *
 * 價格與可買判斷仍由 AcademySeasonEndViewModel（→ purchaseTactic）負責；本檔只補：
 * - 主修屬性相關戰法的本季折扣（預覽價，只到季末）。
 * - 本季小結：本季獲得、本季已花、剩餘、戰法欄數。
 * 實際扣點：走統一帳本（purchaseTacticFromKnowledge → spendKnowledge），季折扣與本檔共用 applySeasonDiscount，預覽價＝實扣價。
 */
import seasonBuyJson from '../../../../resources/data/academy-season-buy.json';
import { ACADEMY_TACTIC_SLOTS, type AcademyStatKey } from './AcademyTypes';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    applySeasonDiscount,
    purchaseTacticFromKnowledge,
    type TacticPurchaseFailReason,
} from './AcademyGraduationPurchase';
import {
    readSnapshotKnowledgeLedger,
    type AcademyKnowledgeLedger,
} from './AcademyKnowledgeLedger';
import type { AcademySkillPointLedger, AcademySkillTier } from './AcademySkillPointLedger';
import { seasonDiscountPctOf } from './AcademyFacilityBonus';
import {
    buildSeasonEndViewModel,
    type SeasonEndCandidate,
    type SeasonEndInput,
    type SeasonEndRow,
    type SeasonEndViewModel,
} from './AcademySeasonEndViewModel';

export interface AcademySeasonBuyRules {
    schemaVersion: number;
    mainStatDiscountPct: number;
}

/** 季末買戰法數值，來自 academy-season-buy.json。 */
export const ACADEMY_SEASON_BUY_RULES: AcademySeasonBuyRules = seasonBuyJson as unknown as AcademySeasonBuyRules;

/**
 * 本季折扣百分比：戰法屬性等於主修屬性時打折，否則 0。tacticStat 或 mainStat 缺值時不打折。
 */
export function seasonMainStatDiscountPct(tacticStat: AcademyStatKey | null, mainStat: AcademyStatKey | null): number {
    if (!tacticStat || !mainStat) return 0;
    return tacticStat === mainStat ? ACADEMY_SEASON_BUY_RULES.mainStatDiscountPct : 0;
}

/**
 * 套用折扣後的預覽學費：price × (100 − pct)%，四捨五入，至少 1；price 為 0（不可買）時維持 0。
 * price 為負數或非有限數時丟錯。
 */
export function previewSeasonPrice(price: number, discountPct: number): number {
    return applySeasonDiscount(price, discountPct);
}

export interface SeasonBuyRowPreview extends SeasonEndRow {
    readonly seasonDiscountPct: number;
    readonly previewPrice: number;
}

/**
 * 為期末加點的每一列補上本季折扣與預覽價。rows 順序不變；tacticStatOf 由呼叫端提供（戰法 id → 屬性）。
 */
export function previewSeasonBuyRows(
    vm: SeasonEndViewModel,
    mainStat: AcademyStatKey | null,
    tacticStatOf: (id: string) => AcademyStatKey | null,
): SeasonBuyRowPreview[] {
    return vm.rows.map((row) => {
        const seasonDiscountPct = seasonMainStatDiscountPct(tacticStatOf(row.id), mainStat);
        return { ...row, seasonDiscountPct, previewPrice: previewSeasonPrice(row.price, seasonDiscountPct) };
    });
}

/** 帶學識點來源欄位的存檔快照（只讀；學識點唯一來源為 knowledgeLedger）。 */
export interface SeasonBuySnapshot {
    readonly knowledgeLedger?: unknown;
    readonly academyPoints?: unknown;
    readonly academyPointsMigrated?: boolean;
    /** 已學會的戰法 id 清單（存檔的 learnedTactics）；已學會者不可重買。 */
    readonly learnedTactics?: unknown;
    /** 學堂等級（存檔的 facilityLevel）；缺值視為 0 級。季折扣由此帶入。 */
    readonly facilityLevel?: number;
}

/** 快照入口的季折扣百分比：由快照學堂等級經 seasonDiscountPctOf 帶入（缺值為 0 級）。 */
function snapshotSeasonDiscountPct(snapshot: SeasonBuySnapshot): number {
    return seasonDiscountPctOf(snapshot.facilityLevel ?? 0);
}

/** 讀出快照中已學會的戰法 id；非陣列或非字串項目一律忽略。 */
function learnedIdsOfSnapshot(snapshot: SeasonBuySnapshot): ReadonlySet<string> {
    const raw = snapshot.learnedTactics;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
}

/** 以統一帳本算出的一列：price 已含主修季折扣，previewPrice 與 price 相同（預覽價＝實扣價）。 */
export interface SnapshotSeasonBuyRow extends SeasonBuyRowPreview {
    readonly hintLevel: number;
}

function candidateWithDiscount(candidate: SeasonEndCandidate, seasonDiscountPct: number): SeasonEndCandidate {
    return { ...candidate, seasonDiscountPct };
}

/**
 * 季末買戰法列表（接單一帳本）：餘額讀 readSnapshotKnowledgeLedger，價格與可買判斷含主修季折扣，
 * 與 buySeasonTacticFromSnapshot 實扣一致。
 */
export function previewSeasonBuyFromSnapshot(
    snapshot: SeasonBuySnapshot,
    _mainStat: AcademyStatKey | null,
    _tacticStatOf: (id: string) => AcademyStatKey | null,
    input: Omit<SeasonEndInput, 'ledger'>,
): SnapshotSeasonBuyRow[] {
    const seasonDiscountPct = snapshotSeasonDiscountPct(snapshot);
    const candidates = input.candidates.map((c) => candidateWithDiscount(c, seasonDiscountPct));
    // 奧義（靜態表聯集呼叫端名單）與已學會（快照 learnedTactics）一律標不可買，預覽與實扣一致。
    const secretIds = [...ACADEMY_TACTIC_TIER_TABLE.secretTacticIds, ...input.secretIds];
    const learnedIds = [...learnedIdsOfSnapshot(snapshot), ...(input.learnedIds ?? [])];
    const vm = buildSeasonEndViewModel({
        ...input,
        candidates,
        secretIds,
        learnedIds,
        ledger: readSnapshotKnowledgeLedger(snapshot),
    });
    return vm.rows.map((row, i) => ({
        ...row,
        seasonDiscountPct: candidates[i].seasonDiscountPct ?? 0,
        previewPrice: row.price,
        hintLevel: candidates[i].hintLevel,
    }));
}

export type SeasonBuyPurchaseResult =
    | { ok: true; price: number; knowledgeLedger: AcademyKnowledgeLedger; academyPointsMigrated: true }
    | { ok: false; price: number; knowledgeLedger: AcademyKnowledgeLedger; reason: TacticPurchaseFailReason };

/**
 * 季末實際買一個戰法：餘額檢查與扣點走統一帳本（spendKnowledge），季折扣與預覽共用 applySeasonDiscount。
 * 回傳新帳本，由呼叫端寫回快照的 knowledgeLedger 並標 academyPointsMigrated；舊 academyPoints 不動。失敗時帳本內容不變。
 */
export function buySeasonTacticFromSnapshot(
    snapshot: SeasonBuySnapshot,
    candidate: { readonly id: string; readonly tier: AcademySkillTier; readonly hintLevel?: number },
    _mainStat: AcademyStatKey | null,
    _tacticStatOf: (id: string) => AcademyStatKey | null,
    options: { purchasesThisSeason: number; spentThisSeason: number; turn?: number },
): SeasonBuyPurchaseResult {
    const ledger = readSnapshotKnowledgeLedger(snapshot);
    const result = purchaseTacticFromKnowledge(ledger, candidate.id, candidate.tier, {
        ...options,
        learnedIds: learnedIdsOfSnapshot(snapshot),
        hintLevel: candidate.hintLevel ?? 0,
        seasonDiscountPct: snapshotSeasonDiscountPct(snapshot),
    });
    if (!result.ok) {
        return { ok: false, price: result.price, knowledgeLedger: ledger, reason: result.reason };
    }
    return { ok: true, price: result.price, knowledgeLedger: result.ledger, academyPointsMigrated: true };
}

export interface SeasonBuySummary {
    /** 本季獲得的學識點（帳本累計獲得 − 季初累計獲得，不為負） */
    readonly earnedThisSeason: number;
    readonly spentThisSeason: number;
    readonly remainingCap: number;
    readonly balance: number;
    readonly learnedCount: number;
    readonly tacticSlotsMax: number;
}

/**
 * 組出本季小結。seasonStartEarned 為季初帳本的累計獲得（呼叫端在季開始時記下）。
 */
export function seasonBuySummary(input: {
    /** 統一帳本或舊三欄帳本皆可（只讀 earned、balance）。 */
    ledger: Pick<AcademySkillPointLedger, 'balance' | 'earned'>;
    seasonStartEarned: number;
    spentThisSeason: number;
    seasonCap: number;
    learnedCount: number;
}): SeasonBuySummary {
    return {
        earnedThisSeason: Math.max(0, input.ledger.earned - input.seasonStartEarned),
        spentThisSeason: Math.max(0, input.spentThisSeason),
        remainingCap: Math.max(0, input.seasonCap - input.spentThisSeason),
        balance: input.ledger.balance,
        learnedCount: Math.max(0, input.learnedCount),
        tacticSlotsMax: ACADEMY_TACTIC_SLOTS,
    };
}
