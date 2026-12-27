/**
 * OwnerChangeFx — 季末演出「易主動態」的純邏輯（PROG-2-12620，不依賴 cc）。
 *
 * 旗標 season-show-tuning 的 ownerChangeFx（預設 false）；驗收可用網址 ?ownerChangeFx=1（只有預覽模式有效）。
 * 只管說明文字、通知與換色節奏，不改歸屬規則、勢力模擬與存檔。
 */
import { previewSearch } from '../systems/PreviewUrl';

/** 州色漸變、整州易主通知的秒數（暫定） */
export const PROVINCE_FADE_SEC = 0.9;
export const PROVINCE_NOTICE_SEC = 1.8;

export function ownerChangeFxOn(tuning: unknown, search?: string): boolean {
    if ((tuning as { ownerChangeFx?: boolean } | null | undefined)?.ownerChangeFx === true) return true;
    const s = search ?? previewSearch();
    return /[?&]ownerChangeFx=1(&|$)/.test(s);
}

export interface ProvinceFlip {
    readonly provinceId: string;
    /** 原本的州底色勢力；無主或查不到為 null */
    readonly from: string | null;
    readonly to: string;
}

/** 州底色（多數持有者）換人才回傳；nationByColor 的 key 為大寫 #RRGGBB。 */
export function provinceFlipOf(
    provinceId: string,
    beforeHex: string | undefined,
    afterHex: string | undefined,
    nationByColor: ReadonlyMap<string, string>,
): ProvinceFlip | null {
    const nation = (hex: string | undefined): string | null => (hex ? nationByColor.get(hex.toUpperCase()) ?? null : null);
    const to = nation(afterHex);
    const from = nation(beforeHex);
    return to && to !== from ? { provinceId, from, to } : null;
}

/** 新舊兩層州色在漸變第 t 秒的透明度（0～255）：一個淡入、一個淡出，不會有某一刻兩層疊成深色。 */
export function crossFade(t: number, sec = PROVINCE_FADE_SEC): { readonly next: number; readonly prev: number; readonly done: boolean } {
    const k = Math.max(0, Math.min(1, t / sec));
    const next = Math.round(255 * k * k * (3 - 2 * k));
    return { next, prev: 255 - next, done: k >= 1 };
}
