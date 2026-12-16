// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：畫面三級＋「請轉橫」遮罩
// 純邏輯、不碰 cc：資料檔 resources/data/screen-orientation-tiers.json（鍵＝Canvas 子節點名稱）。
import tiersJson from '../../../resources/data/screen-orientation-tiers.json';

/** portrait＝直拿可用；scalable＝橫式縮放後勉強可用（不擋）；landscape＝需橫式（直拿時擋住） */
export type ScreenTier = 'portrait' | 'scalable' | 'landscape';

const VALID: readonly ScreenTier[] = ['portrait', 'scalable', 'landscape'];

export function parseTierTable(raw: unknown): Record<string, ScreenTier> {
    const out: Record<string, ScreenTier> = {};
    const tiers = (raw as { tiers?: Record<string, unknown> } | null)?.tiers ?? {};
    for (const k of Object.keys(tiers)) {
        const v = tiers[k];
        if (VALID.includes(v as ScreenTier)) out[k] = v as ScreenTier;
    }
    return out;
}

export const SCREEN_TIERS: Readonly<Record<string, ScreenTier>> = parseTierTable(tiersJson);

/** 沒標級的畫面一律當需橫式（防漏標） */
export function tierOf(hostName: string, table: Readonly<Record<string, ScreenTier>> = SCREEN_TIERS): ScreenTier {
    return table[hostName] ?? 'landscape';
}

/** 直拿時，啟用中的宿主裡第一個「需橫式」的名稱；沒有則 null。橫屏永遠 null。 */
export function findLandscapeOnlyHost(activeHostNames: readonly string[], orientation: 'portrait' | 'landscape', table: Readonly<Record<string, ScreenTier>> = SCREEN_TIERS): string | null {
    if (orientation !== 'portrait') return null;
    for (const n of activeHostNames) if (tierOf(n, table) === 'landscape') return n;
    return null;
}
