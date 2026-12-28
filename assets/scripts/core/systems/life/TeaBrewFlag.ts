/** 茶館泡茶小玩法開關：預設關；只有預覽模式可用網址 ?teaBrew=1 打開，公開版一律忽略 */
export function teaBrewEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])teaBrew=1(?:&|$)/.test(search ?? '');
}
