// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3 期末技能加點（PM 暫定 12/07）；PROG-2-11375（skillbuyentry，接續 #3526）
/**
 * AcademySkillBuyEntry — 「用剩餘學識點學戰法」入口的檢視模型（純函式，不依賴 cc，不接 UI）。
 *
 * 結業或季末時，決定要不要顯示入口、顯示剩餘學識點、可買清單摘要（最多 SKILLBUY_LIST_LIMIT 列）。
 * 價格與可買判斷全部沿用 buildSeasonEndViewModel（同 purchaseTactic 計價），本檔不重寫公式。
 * 文字只回傳 i18n 鍵與參數（SkillBuyText），由呼叫端用語系查表組字；鍵前綴 ui.academy.skillbuy.*。
 * 戰法名稱鍵沿用既有 ui.academy.hint_tactic.<id>。
 */
import {
    ACADEMY_TACTIC_TIER_TABLE,
    planGraduationTactics,
    type AcademyTacticTierTable,
} from '../../core/systems/nurture/AcademyGraduationPurchase';
import type { SeasonEndHostState } from '../../core/systems/nurture/AcademyGraduateLedger';
import { buildSeasonEndViewModel, type SeasonEndRow } from '../../core/systems/nurture/AcademySeasonEndViewModel';
import { ACADEMY_SKILL_POINT_CONFIG, hintDiscountPct } from '../../core/systems/nurture/AcademySkillPointLedger';

/** 入口摘要最多列出幾種戰法；其餘以 moreCount 表示 */
export const SKILLBUY_LIST_LIMIT = 3;

/** 一則文字：i18n 鍵與其參數（{0}、{1}… 依序） */
export interface SkillBuyText {
    readonly key: string;
    readonly args: readonly (string | number)[];
}

export interface SkillBuyListRow {
    readonly id: string;
    /** 戰法名稱的語系鍵（ui.academy.hint_tactic.<id>） */
    readonly nameKey: string;
    /** 實際學費（已含累計計價與提示折扣） */
    readonly price: number;
    readonly affordable: boolean;
    /** 學費文字：有提示折扣時多帶折扣百分比 */
    readonly priceText: SkillBuyText;
}

export interface SkillBuyEntryViewModel {
    /** 要不要顯示入口：季末／結業且至少有一種可用學識點買的戰法 */
    readonly visible: boolean;
    /** 不顯示時的原因，方便測試與紀錄 */
    readonly reason: 'shown' | 'not-season-end' | 'no-purchasable';
    /** 入口按鈕文字 */
    readonly entryText: SkillBuyText;
    /** 至少有一種買得起時才可按 */
    readonly enabled: boolean;
    /** 剩餘學識點 */
    readonly balanceText: SkillBuyText;
    /** 本季還可花的點數（單季上限扣掉已花費） */
    readonly seasonRemainingText: SkillBuyText;
    /** 摘要清單：買得起的排前面，其餘依來源順序；最多 SKILLBUY_LIST_LIMIT 列 */
    readonly rows: readonly SkillBuyListRow[];
    /** 清單外還有幾種可買戰法 */
    readonly moreCount: number;
    readonly moreText: SkillBuyText | null;
    /** 買不起任何一招時的提示（enabled 為 true 時為 null） */
    readonly notEnoughText: SkillBuyText | null;
}

export interface SkillBuyEntryInput {
    /** 呼叫端判定：本次是結業或季末（非季末則入口不顯示） */
    readonly seasonEnd: boolean;
    readonly state: SeasonEndHostState;
    readonly tierTable?: AcademyTacticTierTable;
}

function text(key: string, ...args: (string | number)[]): SkillBuyText {
    return { key, args };
}

function priceTextOf(row: SeasonEndRow, hintLevel: number): SkillBuyText {
    const discount = hintDiscountPct(hintLevel);
    return discount > 0
        ? text('ui.academy.skillbuy.price_discount', row.price, discount)
        : text('ui.academy.skillbuy.price', row.price);
}

/** 組出「用剩餘學識點學戰法」入口的檢視模型。非季末或沒有可買戰法時 visible 為 false。 */
export function buildSkillBuyEntry(input: SkillBuyEntryInput): SkillBuyEntryViewModel {
    const table = input.tierTable ?? ACADEMY_TACTIC_TIER_TABLE;
    const state = input.state;
    const learned = new Set(state.learnedIds);
    const plan = planGraduationTactics(state.poolIds, learned, table);
    const hintOf = (id: string): number => state.hintCounts[id] ?? 0;

    const base = {
        entryText: text('ui.academy.skillbuy.entry'),
        balanceText: text('ui.academy.skillbuy.balance', state.ledger.balance),
        seasonRemainingText: text('ui.academy.skillbuy.season_left', seasonRemainingOf(state)),
    };

    if (!input.seasonEnd) {
        return { ...base, visible: false, reason: 'not-season-end', enabled: false, rows: [], moreCount: 0, moreText: null, notEnoughText: null };
    }
    if (plan.purchasable.length === 0) {
        return { ...base, visible: false, reason: 'no-purchasable', enabled: false, rows: [], moreCount: 0, moreText: null, notEnoughText: null };
    }

    const vm = buildSeasonEndViewModel({
        ledger: state.ledger,
        purchasesThisSeason: state.purchasesThisSeason,
        spentThisSeason: state.spentThisSeason,
        candidates: plan.purchasable.map((offer) => ({ id: offer.id, tier: offer.tier, hintLevel: hintOf(offer.id) })),
        secretIds: table.secretTacticIds,
        learnedIds: state.learnedIds,
    });

    // 奧義與已學會已在 planGraduationTactics 排除，這裡只需排序：買得起的排前面，其餘保持來源順序
    const ordered = [...vm.rows.filter((row) => row.affordable), ...vm.rows.filter((row) => !row.affordable)];
    const listed = ordered.slice(0, SKILLBUY_LIST_LIMIT);
    const enabled = ordered.some((row) => row.affordable);

    const rows: SkillBuyListRow[] = listed.map((row) => ({
        id: row.id,
        nameKey: `ui.academy.hint_tactic.${row.id}`,
        price: row.price,
        affordable: row.affordable,
        priceText: priceTextOf(row, hintOf(row.id)),
    }));
    const moreCount = ordered.length - rows.length;

    return {
        ...base,
        visible: true,
        reason: 'shown',
        enabled,
        rows,
        moreCount,
        moreText: moreCount > 0 ? text('ui.academy.skillbuy.more', moreCount) : null,
        notEnoughText: enabled ? null : text('ui.academy.skillbuy.not_enough'),
    };
}

/** 本季剩餘可花額度（不為負數），與 buildSeasonEndViewModel 的 seasonRemaining 同義 */
function seasonRemainingOf(state: SeasonEndHostState): number {
    return Math.max(0, ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap - state.spentThisSeason);
}
