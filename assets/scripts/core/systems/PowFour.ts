// @spec-source → 使用者裁決 12/28：俘虜處置四種（勸降／關押／斬首／放走）；斬首降名聲與邦交、親友師生結仇
/**
 * PowFour — ?powFour=1 的俘虜四選一規則（純邏輯，不依賴 cc）。旗標關著時沒有任何呼叫端會用到這裡的數字。
 */
import rawTuning from '../../../resources/data/pow-four.json';
import { isAdultAge } from '../../shared/rules/AgeGate';
import type { PowRarity } from './PrisonerOfWar';
import { previewSearch } from './PreviewUrl';

export interface PowFourTuning {
    giftGold: Readonly<Record<PowRarity, number>>;
    giftRateBonus: number;
    giftRateMax: number;
    beheadFameLoss: Readonly<Record<PowRarity, number>>;
    beheadRelationLoss: number;
    /** 忠於舊主（忠誠達此值）只肯當教官 */
    tutorOnlyLoyalty: number;
    /** 活教官俸祿比例 */
    instructorPayRate: number;
    /** 好感達此值，每季可再勸一次上陣 */
    recallFriendship: number;
    recallRate: number;
    /** 斬首是否讓親友結仇（v67 再開） */
    beheadGrudge: boolean;
    grudgeFriendshipOver: number;
    grudgeNamesShown: number;
}

export const POW_FOUR_TUNING = rawTuning as unknown as PowFourTuning;

export function powFourFlagged(search: string = previewSearch()): boolean {
    return /[?&]powFour=1(&|$)/.test(search);
}

/** 四選一的固定順序：勸降、關押、斬首、放走（戰後俘虜窗與監獄畫面共用） */
export const POW_FOUR_ORDER = ['persuade', 'imprison', 'behead', 'release'] as const;

/** 送禮後的勸降成功率：加固定值，加到上限為止；原本就高過上限的不往下扣 */
export function rateAfterCaptiveGift(rate: number, tuning: PowFourTuning = POW_FOUR_TUNING): number {
    return Math.max(rate, Math.min(tuning.giftRateMax, Math.round((rate + tuning.giftRateBonus) * 10) / 10));
}

export type BeheadBlock = 'ruler' | 'minor' | 'age_unknown';

/** 不能斬的原因；君主與未滿 18 歲不可斬，年齡不明也不可斬 */
export function beheadBlockOf(target: { id: string; age?: number }, rulerIds: ReadonlySet<string>): BeheadBlock | null {
    if (rulerIds.has(target.id)) return 'ruler';
    if (typeof target.age !== 'number' || !Number.isFinite(target.age)) return 'age_unknown';
    return isAdultAge(target.age) ? null : 'minor';
}

export const BEHEAD_BLOCK_TEXT: Readonly<Record<BeheadBlock, string>> = {
    ruler: '一國之君不能斬',
    minor: '未滿 18 歲不能斬',
    age_unknown: '年齡不明，不能斬',
};
