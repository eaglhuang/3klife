// @spec-source → 武將台詞系統（PROG-2-9964）；生活技能台詞量產（PROG-2-11374）
/**
 * LifeSkillDialogueLine — 武將做某項生活技能時的台詞（依技能拆檔、懶載入）。
 *
 * 台詞檔為 data/dialogue/life/<locale>/<skillId>.json，內容是 武將 id → 句子陣列（比照應景台詞，每個技能一個檔）。
 * 讀檔沿用 FestiveLineService 的 loadLocalizedDialogueFile；不改既有載入器（LifeSkillLineService 另有用途）。
 * 目前只有 zh-TW；缺檔或武將沒有句子時回 null。
 */
import type { LobbyLineLoader } from './LobbyLineService';
import { DIALOGUE_DATA_DIR, loadLocalizedDialogueFile } from './FestiveLineService';

const LIFE_LOCALE = 'zh-TW';

let _loader: LobbyLineLoader | null = null;

/** 注入讀檔器（與應景台詞共用同一個 loader）。 */
export function setLifeSkillDialogueLoader(loader: LobbyLineLoader | null): void {
    _loader = loader;
}

export function lifeSkillDialogueFilePath(locale: string, skillId: string): string {
    return `${DIALOGUE_DATA_DIR}/life/${locale}/${skillId}`;
}

/** 隨機挑一句該武將在該生活技能的台詞；找不到檔或武將沒有句子回 null。 */
export async function loadLifeSkillLine(
    generalId: string,
    skillId: string,
    random: () => number = Math.random,
): Promise<string | null> {
    if (!_loader) return null;
    const hit = await loadLocalizedDialogueFile(_loader, LIFE_LOCALE, (loc) => lifeSkillDialogueFilePath(loc, skillId));
    if (!hit) return null;
    const lines = (hit.data as Record<string, unknown>)[generalId];
    if (!Array.isArray(lines)) return null;
    const usable = lines.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);
    if (usable.length === 0) return null;
    const idx = Math.min(usable.length - 1, Math.floor(random() * usable.length));
    return usable[idx];
}
