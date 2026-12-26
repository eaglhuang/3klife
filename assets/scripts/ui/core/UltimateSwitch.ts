/**
 * UltimateSwitch — 奧義鈕上的左右切換（使用者 12/25：一招直接放、多招在鈕上切換，不開選單）
 * 純函式、不依賴 cc。
 */
export interface UltimateSwitchItem { used?: boolean; pending?: boolean }

const usable = (item: UltimateSwitchItem | undefined): boolean => !!item && !item.used && !item.pending;

/** 往左（-1）或往右（1）找下一個還能放的奧義，頭尾相接；沒有別的可換就留在原地 */
export function nextUltimateIndex(items: readonly UltimateSwitchItem[], current: number, step: 1 | -1): number {
    const n = items.length;
    for (let i = 1; i < n; i++) {
        const at = (((current + step * i) % n) + n) % n;
        if (usable(items[at])) return at;
    }
    return current;
}

/** 目前該停在哪一招：選中的還能放就不動；放過了自動換下一招；全放過就留在原地 */
export function settleUltimateIndex(items: readonly UltimateSwitchItem[], current: number): number {
    const at = current >= 0 && current < items.length ? current : 0;
    return usable(items[at]) ? at : nextUltimateIndex(items, at, 1);
}

/** 還能放的奧義超過一招才顯示左右箭頭 */
export function canSwitchUltimate(items: readonly UltimateSwitchItem[]): boolean {
    return items.filter((item) => usable(item)).length > 1;
}
