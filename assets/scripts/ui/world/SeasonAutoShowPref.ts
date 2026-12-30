/**
 * 換季自動演出的開關（PROG-2-12294）：存在本機 localStorage，預設開。
 * 只存這一個 key（season_auto_show）；本檔已列入 api-bypass 豁免清單（PROG-2-12298，總 PM 核准）。
 * 關掉後換季照常推進，只是不自動開季末天下演出；大地圖上的「自動演出」鈕切換。
 */
const KEY = 'season_auto_show';

interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

function storage(): StorageLike | null {
    try {
        return (globalThis as { localStorage?: StorageLike }).localStorage ?? null;
    } catch {
        return null;
    }
}

export function isSeasonAutoShowOn(): boolean {
    return storage()?.getItem(KEY) !== '0';
}

export function setSeasonAutoShowOn(on: boolean): void {
    try {
        storage()?.setItem(KEY, on ? '1' : '0');
    } catch {
        /* 儲存失敗不影響本次執行 */
    }
}
