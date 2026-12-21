/**
 * StreetNeedLabel.ts — 市井大街四需求的顯示名稱（cocos 層）。
 * 先走 i18n 鍵（life-need.json 的 labelKeys）；查無譯文時退回這裡的中文後備。
 * 不依賴 cc，便於測試。
 */
import type { NeedKey } from '../StreetNeedBook';

/** 中文後備（三國版四需求）：飽食／精力／名望／志向 */
export const NEED_LABEL_FALLBACK_ZH: Readonly<Record<NeedKey, string>> = {
    hunger: '飽食',
    sleep: '精力',
    social: '名望',
    fun: '志向',
};

/** 取需求顯示名稱：t(key) 若回傳鍵本身（查無譯文）則用中文後備 */
export function needLabel(t: (key: string) => string, key: string, need: NeedKey): string {
    const s = t(key);
    return s && s !== key ? s : NEED_LABEL_FALLBACK_ZH[need];
}
