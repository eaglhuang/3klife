/**
 * LifeSkillArtPaths.ts — 生活技能彈出插圖的資源路徑與缺圖清單（純邏輯，不依賴 cc）
 *
 * - 每項生活技能一張彈出插圖：assets/resources/life/skill-art/popups/<skillId>.png
 * - 讀圖由 UI 端（LifeSkillPracticePanel）以 resources.load 動態載入，關閉時 release。
 * - 沒有圖的技能不報錯：UI 改用 LifeSkillArtFallback 的文字徽章（預設底圖）。
 */

/** resources 內的彈出插圖目錄（相對 assets/resources，無副檔名） */
export const SKILL_POPUP_ART_DIR = 'life/skill-art/popups';

/** 技能代號格式：小寫字母開頭，後接小寫字母、數字、底線 */
const SKILL_ID_PATTERN = /^[a-z][a-z0-9_]*$/;

/**
 * 目前沒有彈出插圖的技能（待美術補圖）。這些技能直接顯示文字徽章，不嘗試讀檔。
 * 補圖後從此清單移除，測試會檢查檔案是否實際存在。
 */
export const SKILL_POPUP_ART_MISSING: readonly string[] = [];

/** 技能代號 → resources 路徑（不含副檔名）；代號不合法回傳 null。 */
export function skillPopupArtPath(skillId: string): string | null {
    const id = (skillId ?? '').trim();
    if (!SKILL_ID_PATTERN.test(id)) return null;
    return `${SKILL_POPUP_ART_DIR}/${id}`;
}

/**
 * 技能彈出插圖的貼圖路徑。這批 png 的 .meta 是 texture 型別（沒有 spriteFrame 子資產），
 * 所以不能用 SpriteFrame 載入，要載 `<路徑>/texture` 的 Texture2D 再包成 SpriteFrame。
 */
export function skillPopupArtTexturePath(skillId: string): string | null {
    const p = skillPopupArtPath(skillId);
    return p === null ? null : `${p}/texture`;
}

/** 該技能是否應嘗試讀取彈出插圖（代號合法且不在缺圖清單）。 */
export function hasSkillPopupArt(skillId: string): boolean {
    return skillPopupArtPath(skillId) !== null && !SKILL_POPUP_ART_MISSING.includes(skillId.trim());
}
