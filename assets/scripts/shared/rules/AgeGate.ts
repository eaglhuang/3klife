/**
 * AgeGate — 年齡門檻的純判定（零 import，遊戲端與伺服端都能引用）。
 * 遊戲端一般走 core/systems/AdultGate（轉出本檔）。
 */
export const ADULT_ONLY_AGE = 18;

/** 主閘：只認有限數字；年齡不明一律當未成年，不放行 */
export function isAdultAge(age: unknown): boolean {
    return typeof age === 'number' && Number.isFinite(age) && age >= ADULT_ONLY_AGE;
}

/** 門檻另有來源的婚戀判定（配表或模組常數）：沒有年齡當 0 */
export function isAtLeast(age: number | null | undefined, min: number): boolean {
    return (age ?? 0) >= min;
}
