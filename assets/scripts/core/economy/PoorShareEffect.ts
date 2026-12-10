/**
 * 清貧共苦效率係數（生活經濟落差表第 7 項，PROG-2-10849）
 *
 * 規格（生活經濟閉環規格書 包18）：府庫黃金不足發薪時武將進入「清貧共苦」，效率 -10%，
 * 府庫黃金回正後自動解除。
 *
 * 純函式：輸入最近一次季末發薪的旗標（SeasonPayrollRule 的 flags.hardTimes），
 * 回傳是否清貧與練習效率係數。不改 GameSession、不改忠誠（忠誠扣減仍由發薪規則既有流程決定）。
 * 解除條件：下一次發薪 hardTimes 為 false 即解除。
 */
import type { PayrollFlags } from './SeasonPayrollRule';

/** 清貧參數（資料檔 assets/resources/data/poor-share.provisional.json，provisional）。 */
export interface PoorShareParams {
    /** 效率降低比例（0～1 之間，不含 1）；0.1＝效率 -10%。 */
    efficiencyPenalty: number;
}

export interface PoorShareEffect {
    /** 是否處於清貧共苦。 */
    active: boolean;
    /** 練習效率係數：清貧時為 1 - efficiencyPenalty，否則為 1。 */
    coefficient: number;
}

/** 讀取清貧參數；缺欄位或超出範圍即拒絕（回傳 null）。 */
export function parsePoorShareParams(raw: unknown): PoorShareParams | null {
    if (!raw || typeof raw !== 'object') return null;
    const penalty = (raw as { efficiencyPenalty?: unknown }).efficiencyPenalty;
    if (typeof penalty !== 'number' || !Number.isFinite(penalty) || penalty < 0 || penalty >= 1) return null;
    return { efficiencyPenalty: penalty };
}

/** 依最近一次季末發薪旗標解析清貧狀態與效率係數。 */
export function resolvePoorShare(flags: Pick<PayrollFlags, 'hardTimes'>, params: PoorShareParams): PoorShareEffect {
    if (!flags.hardTimes) return { active: false, coefficient: 1 };
    // 四捨五入到小數 3 位，避免浮點誤差（1 - 0.1 會得到 0.9 的近似值）
    const coefficient = Math.round((1 - params.efficiencyPenalty) * 1000) / 1000;
    return { active: true, coefficient };
}
