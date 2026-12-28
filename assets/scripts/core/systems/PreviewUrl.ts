/**
 * PreviewUrl — 驗收用網址參數只給預覽模式；公開版讀到的一律是空字串。
 * 開關由 ui/scenes/FirstYearEntry 依 cc 的 PREVIEW 設定。
 */
let previewOn = false;

export function setPreviewUrlSwitches(on: boolean): void {
    previewOn = on;
}

export function previewSearch(): string {
    if (!previewOn) return '';
    return (globalThis as { location?: { search?: string } }).location?.search ?? '';
}

/** 驗收用網址參數只給預覽版：isPreview 傳 cc 的 PREVIEW；打包版一律當沒帶參數 */
export function previewOnlySearch(isPreview: boolean, search: string | null | undefined): string {
    return isPreview === true ? search ?? '' : '';
}
