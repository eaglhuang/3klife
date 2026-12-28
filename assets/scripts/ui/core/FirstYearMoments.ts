// @spec-source → D 的第一年 16 步表：春-4、秋-2、冬-1；只在第一年改造流程生效
/**
 * FirstYearMoments — 第一年的三個當下：換季稱號、守城獎勵、歲末盤點（純邏輯，不依賴 cc）。
 *
 * 銀兩走 reward.claim（grantKey 防重領，不加存檔欄位）；名聲只在首次領到時入帳；
 * 稱號只在當下演出，不寫進存檔。
 */
import type { IApiClient } from '../../shared/api/IApiClient';
import { isApiFail } from '../../shared/api/ApiProtocol';
import type { RewardGrantResult } from '../../shared/api/ApiCommands';
import { getYear1GoalTable } from '../../core/systems/Year1Goals';

export type FirstYearMomentId = 'spring' | 'turban' | 'yearEnd';

export interface FirstYearMoment {
    bundleId: string;
    silver: number;
    fame: number;
    title: readonly [key: string, zhTW: string];
    body: readonly [key: string, zhTW: string];
}

export const FIRST_YEAR_MOMENTS: Readonly<Record<FirstYearMomentId, FirstYearMoment>> = {
    spring: {
        bundleId: 'BUNDLE_Y1_MOMENT_SPRING', silver: 20, fame: 0,
        title: ['year1.moment.spring.title', '春天過去了'],
        body: ['year1.moment.spring.body_v2', '街坊認得你這張臉了。\n街坊開始叫你「熟臉孔」\n銀兩 +20'],
    },
    turban: {
        bundleId: 'BUNDLE_Y1_MOMENT_TURBAN', silver: 25, fame: 20,
        title: ['year1.moment.turban.title_v2', '城郊守住了'],
        body: ['year1.moment.turban.body_v2', '街坊們圍上來道謝。\n街坊開始叫你「護城鄰里」\n名聲 +20　銀兩 +25'],
    },
    yearEnd: {
        bundleId: 'BUNDLE_Y1_MOMENT_YEAR_END', silver: 70, fame: 0,
        title: ['year1.moment.year_end.title', '歲末盤點'],
        body: ['year1.moment.year_end.body_v2', '這一年辛苦了。\n銀兩 +70（歲末銀 20、紅封 50）'],
    },
};

export interface FirstYearFacts {
    rework: boolean;
    year: number;
    season: number;
    completedGoals: readonly string[];
}

const inFirstYear = (f: FirstYearFacts): boolean => f.rework && f.year === getYear1GoalTable().year;

/** 回大廳時該補演的：春天過完、黃巾打贏了（改造流程的「打贏」目標只認黃巾關） */
export function dueFirstYearMoments(f: FirstYearFacts): FirstYearMomentId[] {
    if (!inFirstYear(f)) return [];
    const due: FirstYearMomentId[] = [];
    // 只在夏、秋補演：發放紀錄有筆數上限，不讓條件整年都成立
    if (f.season === 2 || f.season === 3) due.push('spring');
    if (f.completedGoals.includes('y1_first_battle')) due.push('turban');
    return due;
}

/** 歲末盤點卡：第一年冬天、按推進一季（換季前） */
export function isFirstYearYearEndCardDue(f: FirstYearFacts): boolean {
    return inFirstYear(f) && f.season === 4;
}

export interface FirstYearMomentPorts {
    api: Pick<IApiClient, 'cmd'>;
    /** 回實際入帳量（名聲有上限） */
    creditFame(amount: number): number;
    excludeFromYearSilverIncome(amount: number): void;
    save(): Promise<void>;
    /** 壓住存檔到回傳的函式被呼叫：發獎和「不計年收入」要落在同一筆 */
    holdActionSaves?(): () => Promise<void>;
}

/** 領這一刻的獎勵；回 true＝第一次領到，要演出。已領過或失敗回 false（失敗下次再試） */
export async function claimFirstYearMoment(ports: FirstYearMomentPorts, id: FirstYearMomentId): Promise<boolean> {
    const moment = FIRST_YEAR_MOMENTS[id];
    // 名聲先入帳：獎勵指令存發放紀錄時一起落盤，不會有「紀錄存了、名聲沒存」；沒領成就退回
    const fame = moment.fame > 0 ? ports.creditFame(moment.fame) : 0;
    let first = false;
    const release = ports.holdActionSaves?.();
    try {
        const res = await ports.api.cmd<RewardGrantResult>('reward.claim', {
            bundleId: moment.bundleId,
            grantKey: `firstYearMoment:${id}`,
            source: { kind: 'firstYearMoment', ref: id },
        });
        first = !isApiFail(res) && !res.result.replayed;
        if (first) ports.excludeFromYearSilverIncome(moment.silver);
    } catch { /* 下次再試 */ }
    if (!first) {
        if (fame > 0) ports.creditFame(-fame);
        await release?.();
        return false;
    }
    await release?.();
    // 錢已入帳：存檔失敗也照演，之後的自動存檔會再寫
    try { await ports.save(); } catch { /* 略 */ }
    return true;
}
