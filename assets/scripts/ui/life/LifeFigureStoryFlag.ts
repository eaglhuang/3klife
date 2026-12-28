/** 撿回的劇情模式畫面開關：預設關；只有預覽版帶 ?figureStory=1 才開 */
export function figureStoryPageEnabled(isPreview: boolean, search: string | null | undefined): boolean {
    return isPreview === true && /(?:^|[?&])figureStory=1(?:&|$)/.test(search ?? '');
}
