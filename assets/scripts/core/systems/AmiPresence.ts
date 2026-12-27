/**
 * AmiPresence — 「阿米登場了沒」的共用唯讀查詢（純邏輯，不依賴 cc、不存檔）。
 *
 * 規則：第一年改造的新流程存檔，打贏黃巾劇情關（FIRST_YEAR_STORY_STAGE_ID）阿米才登場；
 * 一般流程、開關關、舊存檔一律視為已登場。判定在 GameSession.hasMetAmi，由 ServiceLoader 接上；沒接上視為已登場。
 */
let appeared: (() => boolean) | null = null;
let namelessName: (() => string) | null = null;

const AMI_NAMES = /阿米|アミ|\bAmi\b/g;

export function connectAmiPresence(query: () => boolean, nameless: () => string): void {
    appeared = query;
    namelessName = nameless;
}

export function isAmiAppeared(): boolean {
    return appeared?.() ?? true;
}

/** 未登場時把文字裡的名字換成無名稱呼；已登場原樣回傳 */
export function hideUnmetAmi(text: string): string {
    if (text.search(AMI_NAMES) < 0 || isAmiAppeared()) return text;
    return text.replace(AMI_NAMES, namelessName?.() ?? '幫手');
}
