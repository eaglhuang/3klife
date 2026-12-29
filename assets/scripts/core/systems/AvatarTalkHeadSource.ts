// @spec-source → issue 5478（點頭像說話的小 Q 頭：少年身分由呼叫端明確帶入，不做全域判定）
/**
 * AvatarTalkHeadSource — 點頭像說話泡泡的小頭來源（純邏輯，不依賴 cc）。
 * youth=true 才取少年圖；沒帶就取原本的成年頭像。快取鍵依身分分開，少年與成年不串用。
 */

export interface AvatarTalkHeadLoaders<F> {
    youth(id: string): Promise<F | null>;
    adult(id: string): Promise<F | null>;
}

/** 快取鍵：同一武將的少年圖與成年圖分開存 */
export function avatarTalkHeadKey(id: string, youth: boolean): string {
    return youth ? `youth:${id}` : `adult:${id}`;
}

/** 依呼叫端帶入的身分取頭像：youth 為 true 取少年來源，否則取原本成年來源 */
export function loadAvatarTalkHead<F>(id: string, youth: boolean, loaders: AvatarTalkHeadLoaders<F>): Promise<F | null> {
    return youth ? loaders.youth(id) : loaders.adult(id);
}
