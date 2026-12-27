/**
 * PasserbyZhOnly.ts — 只有繁中的路人（醉漢、歌女）與未滿 18 歲武將的同框規則（純函式，不依賴 cc）
 *
 *  - 醉漢（drunkard）、歌女（songstress）只有繁中台詞與圓牌字；非 zh-TW 語系整個不出現；
 *  - 這兩種路人不與未滿 18 歲的武將同框互動：落點不相鄰（水平距離內不上場），也不配對（武將反應不接）；
 *  - 年齡查不到一律當未成年（保守）。
 */

/** 只在繁中出現的路人職業 */
export const ZH_ONLY_PASSERBY_OCCUPATIONS: readonly string[] = ['drunkard', 'songstress'];
export const PASSERBY_ZH_LOCALE = 'zh-TW';
export const ADULT_ONLY_MIN_AGE = 18;
/** 落點不相鄰：與未成年武將的水平距離要大於這個倍數（乘路人直徑） */
export const MINOR_CLEAR_REL = 3;

/** 是不是只在繁中出現的職業 */
export function passerbyZhOnly(occupation: string): boolean {
    return ZH_ONLY_PASSERBY_OCCUPATIONS.indexOf(occupation) >= 0;
}

/** 此語系下這位路人會不會出現（非 zh-TW 的醉漢、歌女不出現） */
export function passerbyShownIn(occupation: string, locale: string): boolean {
    return !passerbyZhOnly(occupation) || locale === PASSERBY_ZH_LOCALE;
}

/** 未滿 18 歲；年齡不是有限數字就當未成年 */
export function isMinorAge(age: number | undefined | null): boolean {
    return typeof age !== 'number' || !Number.isFinite(age) || age < ADULT_ONLY_MIN_AGE;
}

/** 落點是否與任一未成年武將相鄰（x 為水平中心，d 為路人直徑） */
export function nearMinor(x: number, minorXs: readonly number[], d: number): boolean {
    return minorXs.some((m) => Math.abs(m - x) <= d * MINOR_CLEAR_REL);
}

/** 這位路人此刻能不能上場（只在繁中的，不得靠近未成年武將） */
export function passerbyFreeFromMinor(occupation: string, x: number, minorXs: readonly number[], d: number): boolean {
    return !passerbyZhOnly(occupation) || !nearMinor(x, minorXs, d);
}
