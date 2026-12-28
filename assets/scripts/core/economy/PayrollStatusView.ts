/**
 * 府庫與欠薪狀態的純邏輯（PROG-2-10838）：府庫總覽數字與個人欠薪徽章。
 * 只算數字與分級，不讀場景；畫面元件（TreasuryStatusWidget、SalaryArrearsBadge）只負責顯示。
 * 門檻來自 data/payroll-status-ui.provisional.json；欠薪參數沿用 season-payroll.provisional.json。
 */
import { goldPayrollTotal, type SeasonPayrollConfig } from './SeasonPayrollRule';

export interface PayrollStatusUiParams {
    /** 府庫黃金不足幾季的薪水時，總覽標為紅色（府庫吃緊）。 */
    lowTreasurySeasons: number;
    /** 欠薪幾季以上才顯示徽章（1 ＝ 只要欠一季就顯示）。 */
    badgeMinArrears: number;
    /** 大廳名冊徽章的呈現：worst ＝ 最需注意的一位（預設）；summary ＝ 欠薪人數彙總。 */
    displayMode?: PayrollBadgeDisplayMode;
}

export type PayrollBadgeDisplayMode = 'worst' | 'summary';

const BADGE_DISPLAY_MODES: readonly PayrollBadgeDisplayMode[] = ['worst', 'summary'];

/**
 * 解析 payroll-status-ui JSON；缺欄位或不是非負整數即回傳 null（明確失敗，不靜默補值）。
 * displayMode 未填時視為 'worst'；填了但不是可認的值也回傳 null。
 */
export function parsePayrollStatusUiParams(raw: unknown): PayrollStatusUiParams | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Record<string, unknown>;
    const lowTreasurySeasons = src.lowTreasurySeasons;
    const badgeMinArrears = src.badgeMinArrears;
    if (typeof lowTreasurySeasons !== 'number' || !Number.isInteger(lowTreasurySeasons) || lowTreasurySeasons < 0) return null;
    if (typeof badgeMinArrears !== 'number' || !Number.isInteger(badgeMinArrears) || badgeMinArrears < 1) return null;
    const rawMode = src.displayMode ?? 'worst';
    const displayMode = BADGE_DISPLAY_MODES.find((m) => m === rawMode);
    if (!displayMode) return null;
    return { lowTreasurySeasons, badgeMinArrears, displayMode };
}

export interface TreasurySummaryInput {
    /** 府庫黃金；null 表示府庫尚未建立。 */
    treasuryGold: number | null;
    payees: readonly { rank: number }[];
    config: SeasonPayrollConfig;
    params: PayrollStatusUiParams;
}

export interface TreasurySummaryView {
    treasuryGold: number;
    /** 下季預估黃金薪水總額（不含稅）。 */
    seasonGold: number;
    /** 下季預估糧草薪水總額。 */
    seasonGrain: number;
    /** 下季預估商業稅入（與季末結算同式：黃金薪水總額 × commerceTaxPercent / 100，向下取整）。 */
    taxGold: number;
    headcount: number;
    /** 府庫黃金可支付幾季的黃金薪水（不含稅）。 */
    seasonsCovered: number;
    lowTreasury: boolean;
}

/** 府庫總覽；府庫尚未建立時回傳 null（畫面顯示「尚未發薪」）。 */
export function buildTreasurySummary(input: TreasurySummaryInput): TreasurySummaryView | null {
    if (input.treasuryGold === null) return null;
    const seasonGold = goldPayrollTotal(input.payees);
    const seasonGrain = input.payees.reduce((sum, p) => sum + Math.max(0, Math.floor(p.rank)) * input.config.grainPerRank, 0);
    const taxGold = Math.floor((seasonGold * input.config.commerceTaxPercent) / 100);
    const seasonsCovered = seasonGold > 0 ? Math.floor(input.treasuryGold / seasonGold) : Number.POSITIVE_INFINITY;
    return {
        treasuryGold: input.treasuryGold,
        seasonGold,
        seasonGrain,
        taxGold,
        headcount: input.payees.length,
        seasonsCovered,
        lowTreasury: seasonsCovered < input.params.lowTreasurySeasons,
    };
}

export type ArrearsTone = 'owed' | 'danger';

export interface ArrearsBadgeView {
    visible: boolean;
    /** owed：欠薪中；danger：快離職（忠誠已達門檻且仍欠薪，或已進入警告）。 */
    tone: ArrearsTone;
    /** worst 模式：最需注意的那位的欠薪季數；summary 模式：全名冊欠薪最久的季數。 */
    arrears: number;
    /** 只在 summary 模式有值：欠薪達門檻的人數（0 時 visible 為 false）。 */
    headcount?: number;
}

/**
 * 個人欠薪徽章。快離職判定：仍欠薪且（上一季已警告，或忠誠 ≤ departLoyaltyThreshold）；快離職即使未達欠薪門檻也顯示。
 * 轉蛋名將與主將不會下野，但仍照常顯示欠薪。
 */
export function arrearsBadgeView(
    person: { arrears: number; warned: boolean; loyalty: number },
    config: SeasonPayrollConfig,
    params: PayrollStatusUiParams,
): ArrearsBadgeView {
    const arrears = Math.max(0, Math.floor(person.arrears));
    const danger = arrears > 0 && (person.warned || person.loyalty <= config.departLoyaltyThreshold);
    // 快離職一律顯示紅字，不受 badgeMinArrears 門檻限制。
    const visible = arrears >= params.badgeMinArrears || danger;
    return { visible, tone: danger ? 'danger' : 'owed', arrears };
}

/**
 * 大廳府庫條旁的欠薪徽章（全名冊彙總）：挑出最需要注意的一位武將。
 * 排序：快離職（danger）優先，其次欠薪季數較多者；沒有任何武將達門檻則 visible 為 false。
 * displayMode 為 summary 時改為彙總：人數＋欠薪最久季數（tone 只要有一人快離職即為 danger）。
 */
export function rosterArrearsBadgeView(
    payees: readonly { loyalty: number; arrears: number; warned: boolean }[],
    config: SeasonPayrollConfig,
    params: PayrollStatusUiParams,
): ArrearsBadgeView {
    if (params.displayMode === 'summary') return rosterArrearsSummaryView(payees, config, params);
    let worst: ArrearsBadgeView = { visible: false, tone: 'owed', arrears: 0 };
    for (const person of payees) {
        const view = arrearsBadgeView(person, config, params);
        if (!view.visible) continue;
        const beats = !worst.visible
            || (view.tone === 'danger' && worst.tone !== 'danger')
            || (view.tone === worst.tone && view.arrears > worst.arrears);
        if (beats) worst = view;
    }
    return worst;
}

/** 名冊彙總模式：達門檻的人數、欠薪最久季數、是否有人快離職。0 人時 visible 為 false。 */
function rosterArrearsSummaryView(
    payees: readonly { loyalty: number; arrears: number; warned: boolean }[],
    config: SeasonPayrollConfig,
    params: PayrollStatusUiParams,
): ArrearsBadgeView {
    let headcount = 0;
    let longest = 0;
    let anyDanger = false;
    for (const person of payees) {
        const view = arrearsBadgeView(person, config, params);
        if (!view.visible) continue;
        headcount += 1;
        longest = Math.max(longest, view.arrears);
        if (view.tone === 'danger') anyDanger = true;
    }
    if (headcount === 0) return { visible: false, tone: 'owed', arrears: 0, headcount: 0 };
    return { visible: true, tone: anyDanger ? 'danger' : 'owed', arrears: longest, headcount };
}

/** 府庫條要不要顯示：府庫蓋好（有摘要）或有上季發薪明細才顯示 */
export function treasuryBarVisible(view: TreasurySummaryView | null, detailLines: readonly string[]): boolean {
    return view !== null || detailLines.length > 0;
}

/** 名冊與詳情共用：只為需要顯示徽章的武將產生 view（沒欠薪或未達門檻者不進 Map，畫面就不佔位）。 */
export function buildArrearsBadgeViews(
    payees: readonly { id: string; arrears: number; warned: boolean; loyalty: number }[],
    config: SeasonPayrollConfig,
    params: PayrollStatusUiParams,
): Map<string, ArrearsBadgeView> {
    const out = new Map<string, ArrearsBadgeView>();
    for (const p of payees) {
        const view = arrearsBadgeView(p, config, params);
        if (view.visible) out.set(p.id, view);
    }
    return out;
}
