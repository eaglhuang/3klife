/**
 * StreetAtlasIndex.ts — 大街介面圖集的純索引（無 cc 相依，供測試）。
 *
 * 資料來源：assets/resources/ui-atlas/street/street_atlas.json（由 tools_node/gen-street-atlas.js 產生）。
 * 用法：呼叫端仍用原散圖路徑查詢；命中就從圖集切出，未命中照舊載入散圖。
 * 離開大街：releaseStreetAtlas() 以 STREET_ATLAS_TAG 釋放借用，預設不銷毀，帶 autoReleaseTexture。
 */

export const STREET_ATLAS_TAG = 'ui-atlas:street';
export const STREET_ATLAS_DIR = 'ui-atlas/street';

export interface StreetAtlasSheetInfo {
    file: string;
    size: number;
    images: number;
    usedPct: number;
}

export interface StreetAtlasFrame {
    sheet: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface StreetAtlasManifest {
    sheetSize: number;
    pad: number;
    group: string;
    sheets: StreetAtlasSheetInfo[];
    frames: Record<string, StreetAtlasFrame>;
}

/** 原散圖路徑（assets/resources 起算，含副檔名）→ 圖集矩形；未命中回傳 null。 */
export function streetAtlasFrameOf(manifest: StreetAtlasManifest, originalPath: string): StreetAtlasFrame | null {
    const key = originalPath.replace(/\\/g, '/');
    return Object.prototype.hasOwnProperty.call(manifest.frames, key) ? manifest.frames[key] : null;
}

/** 圖集檔（不含副檔名）的 resources 路徑，供 ResourceManager 載入。 */
export function streetAtlasSheetPaths(manifest: StreetAtlasManifest): string[] {
    return manifest.sheets.map((s) => `${STREET_ATLAS_DIR}/${s.file.replace(/\.png$/i, '')}`);
}

/** 離開大街：釋放本標籤借用的圖集貼圖。不銷毀（destroy 需明確要求，本函式不做）。 */
export function releaseStreetAtlas(res: { releaseByTag(tag: string, opts?: { autoReleaseTexture?: boolean }): void }): void {
    res.releaseByTag(STREET_ATLAS_TAG, { autoReleaseTexture: true });
}
