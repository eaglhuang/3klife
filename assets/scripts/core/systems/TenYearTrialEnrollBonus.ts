/**
 * TenYearTrialEnrollBonus — 十歲歷練 → 15 歲學府入學的起始加成（規格 §8.2，純邏輯，不依賴 cc、不寫存檔）。
 *
 * - 換算值來自 assets/resources/data/ten-year-trial-enroll.json（標 provisional 的項目需企劃確認）。
 * - 職業屬性換成五維：路線主屬性每 1 點 ×0.3，平分給該路兩條主五維（主五維取自 ten-year-trial.json），每項上限 +20，取整。
 * - 評級加成（絕 +3、精 +2、良 +1、凡 0）加在兩條主五維上，不計入上限 +20。
 * - 學府單項 500、總和 2000 的上限沿用 createAcademySnapshot 內既有的 clampAcademyStats。
 * - 一名孩子只兌現一次：帳本 peek 只看還沒消耗的獎勵，consume 由入學落盤成功後才呼叫（見 AcademyFlowController.enroll）。
 * - 開關：沒開 ?trialPath=1 時 makeTrialEnrollHooks 回傳 undefined，學府流程完全不變。
 */
import { TenYearTrialConfig, TrialRouteId, TrialStat, TRIAL_STATS } from './TenYearTrialConfig';
import { TrialRewardLedger, TrialRewardSummary, isTenYearTrialPreviewOn } from './TenYearTrialFlow';

export interface TrialEnrollBonusData {
    provisional: boolean;
    careerToStat: { numerator: number; denominator: number };
    perStatCap: number;
    mainSplit: { numerator: number; denominator: number };
    rounding: { mode: 'floor' };
    gradeBonus: Record<string, number>;
    statCap: number;
    totalCap: number;
}

export interface TrialEnrollBonus {
    childId: string;
    route: TrialRouteId;
    grade: string;
    /** 各五維加成（非主五維為 0） */
    stats: Record<TrialStat, number>;
    /** 五維加成合計（顯示「起始 +X」用） */
    total: number;
    /** 學府單項上限（套用時逐項夾住） */
    statCap: number;
}

function zeroStats(): Record<TrialStat, number> {
    return { str: 0, int: 0, lea: 0, cha: 0, pol: 0 };
}

/** 依 §8.2 換算一趟歷練的起始加成；路線分數為 0 時回傳全 0（總和 0） */
export function computeTrialEnrollBonus(config: TenYearTrialConfig, summary: TrialRewardSummary, data: TrialEnrollBonusData): TrialEnrollBonus {
    const route = summary.path;
    const [a, b] = config.paths[route].mainStats;
    const points = Math.max(0, Math.floor(summary.attr[route] ?? 0));
    const perStatRaw = Math.floor(
        (points * data.careerToStat.numerator * data.mainSplit.numerator)
        / (data.careerToStat.denominator * data.mainSplit.denominator),
    );
    const conversion = Math.min(data.perStatCap, perStatRaw);
    const grade = summary.grade ?? '';
    const gradeAdd = data.gradeBonus[grade] ?? 0;
    const stats = zeroStats();
    stats[a] = conversion + gradeAdd;
    stats[b] = conversion + gradeAdd;
    const total = TRIAL_STATS.reduce((sum, s) => sum + stats[s], 0);
    return { childId: summary.childId, route, grade, stats, total, statCap: data.statCap };
}

/** 把加成加進學府起始五維（逐項上限 statCap；總和 2000 由 clampAcademyStats 接手） */
export function applyTrialEnrollBonus<T extends Record<TrialStat, number>>(base: T, bonus: TrialEnrollBonus): T {
    const out = { ...base };
    for (const s of TRIAL_STATS) out[s] = Math.min(bonus.statCap, base[s] + bonus.stats[s]);
    return out;
}

export interface TrialEnrollHooks {
    /** 這名孩子還沒消耗的歷練獎勵換算結果；沒有或已消耗回 null */
    bonusFor(childId: string): TrialEnrollBonus | null;
    /** 入學落盤成功後呼叫：標記已兌現，之後同一孩子不再套用 */
    consume(childId: string): void;
}

/** 接線工廠：沒開 ?trialPath=1 回傳 undefined（學府流程完全不走這條路） */
export function makeTrialEnrollHooks(opts: {
    search: string | null | undefined;
    ledger: TrialRewardLedger;
    config: TenYearTrialConfig;
    data: TrialEnrollBonusData;
}): TrialEnrollHooks | undefined {
    if (!isTenYearTrialPreviewOn(opts.search)) return undefined;
    return {
        bonusFor: (childId) => {
            const summary = opts.ledger.peekEnrollBonus(childId);
            return summary ? computeTrialEnrollBonus(opts.config, summary, opts.data) : null;
        },
        consume: (childId) => { opts.ledger.consumeEnrollBonus(childId); },
    };
}
