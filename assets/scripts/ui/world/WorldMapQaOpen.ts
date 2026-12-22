/**
 * WorldMapQaOpen — QA 掛鉤：預覽模式＋網址 ?qaWorldMap=1 時，進大廳後自動開天下大地圖。
 * 只在預覽模式生效；正式建置沒有預覽旗標，網址即使帶了也不會觸發。
 */

/** 網址參數 previewMode=1|true，或 localStorage PREVIEW_MODE=true（與 LoadingScene 同一套判斷）。 */
export function isPreviewModeOn(search: string | null | undefined, storedPreviewMode: string | null | undefined): boolean {
    try {
        const q = new URLSearchParams(search ?? '');
        const mode = q.get('previewMode') ?? q.get('PREVIEW_MODE');
        return mode === 'true' || mode === '1' || storedPreviewMode === 'true';
    } catch {
        return false;
    }
}

/** 只有預覽模式下網址帶 qaWorldMap=1 才為真。 */
export function isQaWorldMapOpenRequested(search: string | null | undefined, storedPreviewMode: string | null | undefined): boolean {
    try {
        const qa = new URLSearchParams(search ?? '').get('qaWorldMap');
        return qa === '1' && isPreviewModeOn(search, storedPreviewMode);
    } catch {
        return false;
    }
}
