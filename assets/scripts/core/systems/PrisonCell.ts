/**
 * PrisonCell — 監獄畫面的純邏輯（不依賴 cc）
 *
 * 職責：
 *   - 把 session.prison.prisoners（已關押的俘虜）整理成監獄列表的資料列
 *   - 計算被關了幾季（被俘天數以季為單位，對應 PrisonEntry.imprisonedSeason = totalSeasonsElapsed）
 *   - 探望台詞：依俘虜與當下季數決定性地挑一句，同一個人同一季看到的台詞不會跳來跳去
 *
 * 只讀存檔狀態，不改關押、招降、釋放等處置（規格未定，留給後續裁決）。
 */
import type { PrisonEntry } from './PrisonerOfWar';

export interface PrisonCellRow {
    targetUid: string;
    targetName: string;
    /** 被關了幾季（至少 0）；舊存檔缺入獄季時為 null，畫面顯示「不詳」 */
    seasonsHeld: number | null;
    /** 每季產出情報 */
    intelPerSeason: number;
    /** 每季產出資源 */
    resourcePerSeason: number;
}

/** 探望台詞（暫定白話，無血腥字眼；四語系待 i18n 落地後改走 key） */
export const PRISON_VISIT_LINES: readonly string[] = [
    '這裡的月亮看久了，倒也挺清靜的。',
    '你還記得來看我，我算是沒白等。',
    '飯菜還行，就是床板硬了點。',
    '想通了再來找我聊聊吧，我不急。',
    '輸給你我服氣，只是心裡還不甘。',
];

/** 被關了幾季；季數倒退回 0；缺入獄季回 null（舊存檔） */
export function seasonsHeldOf(imprisonedSeason: number | null | undefined, nowSeason: number): number | null {
    if (typeof imprisonedSeason !== 'number' || !Number.isFinite(imprisonedSeason)) return null;
    const held = Math.floor(nowSeason) - Math.floor(imprisonedSeason);
    return Number.isFinite(held) && held > 0 ? held : 0;
}

/** 組監獄列表；保持存檔中的關押順序（先關的在前） */
export function buildPrisonCellRows(prisoners: readonly PrisonEntry[], nowSeason: number): PrisonCellRow[] {
    return prisoners.map((p) => ({
        targetUid: p.targetUid,
        targetName: p.targetName,
        seasonsHeld: seasonsHeldOf(p.imprisonedSeason, nowSeason),
        intelPerSeason: p.yieldPerSeason.intel,
        resourcePerSeason: p.yieldPerSeason.resource,
    }));
}

/** 決定性的探望台詞：同一位俘虜、同一季，永遠回同一句 */
export function pickVisitLine(targetUid: string, nowSeason: number, lines: readonly string[] = PRISON_VISIT_LINES): string {
    if (lines.length === 0) return '';
    let hash = 0;
    const key = `${targetUid}#${Math.floor(nowSeason)}`;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return lines[hash % lines.length];
}
