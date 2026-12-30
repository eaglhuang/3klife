// @spec-source → 直式大廳 B 版（總 PM 12/16 裁決）：「任務」合併清單，軍務／內政 8 件一頁看完
/**
 * LobbyPortraitMissionListData — 直式「任務」清單的資料整理（純函式，不依賴 cc，tests 直接跑）。
 *
 * 兩面任務牆（軍務／外交、內政／人脈）各自只列未接取的任務，合成上下兩段、一列一件。
 * 同一個難度字一定同一個顏色（總 PM 12/16 定稿修正），顏色表在這裡，畫面與測試共用。
 */
export interface PortraitMissionRowInput {
    readonly taskId: string;
    readonly title: string;
    readonly difficultyText: string;
    /** 副行：獎勵量級（例「量級：★★」）或官階字 */
    readonly subText: string;
}

export interface PortraitMissionSection {
    readonly id: 'military' | 'domestic';
    readonly titleKey: string;
    readonly titleZh: string;
    readonly rows: readonly PortraitMissionRowInput[];
}

/** 每段最多列幾件（兩段共 8 件） */
export const PORTRAIT_MISSION_ROWS_PER_SECTION = 4;

export function buildPortraitMissionSections(
    military: readonly PortraitMissionRowInput[],
    domestic: readonly PortraitMissionRowInput[],
): PortraitMissionSection[] {
    return [
        { id: 'military', titleKey: 'ui.portrait.missions.military', titleZh: '軍務／外交', rows: military.slice(0, PORTRAIT_MISSION_ROWS_PER_SECTION) },
        { id: 'domestic', titleKey: 'ui.portrait.missions.domestic', titleZh: '內政／人脈', rows: domestic.slice(0, PORTRAIT_MISSION_ROWS_PER_SECTION) },
    ];
}

/** 任務鈕上的件數（兩段加總；0 表示不顯示紅點） */
export function portraitMissionBadgeCount(sections: readonly PortraitMissionSection[]): number {
    return sections.reduce((n, s) => n + s.rows.length, 0);
}

/** 難度字 → 標籤底色（十六進位）。同字同色；沒收錄的難度走灰色 */
const DIFFICULTY_COLORS: Readonly<Record<string, string>> = Object.freeze({
    簡單: '3E8E5A',
    普通: '3F6FB0',
    精英: '8A4FB0',
    進階: 'C07A2A',
    地獄: 'B03A3A',
});
const DIFFICULTY_FALLBACK = '6B6B6B';

export function difficultyTagColor(difficultyText: string): string {
    return DIFFICULTY_COLORS[difficultyText] ?? DIFFICULTY_FALLBACK;
}
