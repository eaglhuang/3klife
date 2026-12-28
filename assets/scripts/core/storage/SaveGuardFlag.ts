/** 存檔保護第 1 階段開關：預設關；只有預覽模式可用網址 ?saveGuard=1 打開，公開版一律忽略 */
export function saveGuardEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])saveGuard=1(?:&|$)/.test(search ?? '');
}
