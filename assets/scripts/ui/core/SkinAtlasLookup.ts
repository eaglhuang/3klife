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
