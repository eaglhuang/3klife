/**
 * LifeSceneArt.ts — 生活場景背景圖路徑（純邏輯，不依賴 cc）
 *
 * 場景底圖位於 assets/resources/life/scenes/<sceneId>.png（PROG-2-10501～10506）。
 * Cocos 把圖片匯成 directory 之下的 spriteFrame 子資源，resources.load 用 `<dir>/<name>/spriteFrame`。
 * sceneId 只允許小寫英數與底線，避免路徑穿越；不合法或缺圖時由呼叫端退回既有背景。
 */

const SCENE_ART_DIR = 'life/scenes';
const SCENE_ID_PATTERN = /^[a-z][a-z0-9_]*$/;

/** 合法的 sceneId 才回傳 resources 路徑；否則 null（呼叫端應退回既有背景）。 */
export function sceneArtPath(sceneId: string): string | null {
    if (typeof sceneId !== 'string' || !SCENE_ID_PATTERN.test(sceneId)) return null;
    return `${SCENE_ART_DIR}/${sceneId}/spriteFrame`;
}
