/**
 * SkinAtlasLookup.ts — UISkinResolver 取圖的圖集分流（無 cc 相依，供測試）。
 *
 * - UI_ATLAS_SKIN_RESOLVER_ENABLED 預設 false：關閉時只呼叫 direct（原路散圖），行為與改動前相同，atlas 完全不呼叫。
 * - 開啟時：先 atlas（經 UiAtlasImage 統一入口，依 tag 找）；命中回傳圖集切片；
 *   未命中或圖集讀取失敗 → 退回 direct（原路）。
 */

export const UI_ATLAS_SKIN_RESOLVER_ENABLED = false;

export async function loadSkinFrameViaAtlas<T>(
    path: string,
    direct: (p: string) => Promise<T | null>,
    atlas: (p: string) => Promise<T | null>,
    enabled: boolean = UI_ATLAS_SKIN_RESOLVER_ENABLED,
): Promise<T | null> {
    if (!enabled) return direct(path);
    let hit: T | null = null;
    try {
        hit = await atlas(path);
    } catch {
        hit = null;
    }
    if (hit) return hit;
    return direct(path);
}

/**
 * 圖集有沒有縮小尺寸版（lite）。目前共用／大街／武將詳情圖集都只有原尺寸，故為 false。
 * 為 false 時，preferLite 沒有縮小版就不查圖集（不因圖集載入更大的圖），直接原路載入。
 */
export const UI_ATLAS_HAS_LITE_SIZE = false;

/**
 * preferLite 路徑取圖：
 * 1. 有縮小版（lite）→ 用縮小版，不碰圖集、不走原路。
 * 2. 沒有縮小版 → 只有「開關開啟且圖集有 lite 尺寸」才查圖集；其餘直接原路（direct）。
 * lite 讀取丟錯視同沒有縮小版。
 */
export async function loadPreferLiteSkinFrame<T>(
    path: string,
    lite: (p: string) => Promise<T | null>,
    direct: (p: string) => Promise<T | null>,
    atlas: (p: string) => Promise<T | null>,
    opts: { enabled?: boolean; atlasHasLite?: boolean } = {},
): Promise<T | null> {
    const enabled = opts.enabled ?? UI_ATLAS_SKIN_RESOLVER_ENABLED;
    const atlasHasLite = opts.atlasHasLite ?? UI_ATLAS_HAS_LITE_SIZE;
    let hit: T | null = null;
    try {
        hit = await lite(path);
    } catch {
        hit = null;
    }
    if (hit) return hit;
    if (!enabled || !atlasHasLite) return direct(path);
    return loadSkinFrameViaAtlas(path, direct, atlas, enabled);
}
