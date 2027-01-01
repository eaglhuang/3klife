// @spec-source → 總PM 2026-12-26：戀愛、結親、喝酒只給成年人（docs/patches/adult-only-gate-1227a.patch）
/**
 * AdultGate — 全遊戲唯一的「能不能碰戀愛／喝酒內容」判定（純 TS）。
 * 未滿 18＝未成年；年齡不明一律當未成年，不放行。
 * 年齡要用**實際年齡**（名冊上的那一筆；少年版是 15 歲起），不要拿 generals.json 的成年模板去判。
 * 新增提親、喝酒入口一律呼叫這裡；tests/AdultGate.test.ts 會掃配偶寫入點。
 */
import { ADULT_ONLY_AGE, isAdultAge } from '../../shared/AdultAge';

/** 判定本身放在共用規則（PROG-2-12717），伺服器裁決提親命令用同一份 */
export { ADULT_ONLY_AGE, isAdultAge };
/** 含酒的生活作品送禮標籤 */
export const WINE_GIFT_TAG = 'tag_wine';

let actualAgeSource: ((generalId: string) => number | undefined) | null = null;

/** GameSession 啟動時掛上；沒掛＝年齡不明＝不放行 */
export function setActualAgeSource(source: ((generalId: string) => number | undefined) | null): void {
    actualAgeSource = source;
}

export function isAdultId(generalId: string): boolean {
    return isAdultAge(actualAgeSource?.(generalId));
}
