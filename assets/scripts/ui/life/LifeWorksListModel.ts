/**
 * LifeWorksListModel — 「我的作品」清單的純資料整理（不依賴 cc）
 *
 * 只負責排序與組出每列要顯示的內容（名稱、品質鍵、哪一年哪一季做的）；
 * 文字翻譯與畫面節點由 cocos/LifeWorksPanel.ts 負責。
 */
import { workDisplayName } from '../../core/life/LifeWorks';
import type { LifeWork, WorkQuality } from '../../core/life/LifeWorks';

export interface WorkListRow {
    uid: string;
    name: string;
    qualityKey: string;
    year: number;
    season: number;
    recipeId: string;
    /** 第一位作者（插圖照作者的技能、「某某做的」用） */
    makerId: string;
    skillId: string;
    heirloom: boolean;
}

export interface GridWindow {
    /** 畫面上第一格與最後一格之後的索引 */
    start: number;
    end: number;
    /** 夾在合法範圍內的最上列 */
    topRow: number;
}

/** 圖格一次只顯示 rows 列；上下滑一次移一列，超出範圍會夾回來 */
export function gridWindow(count: number, cols: number, rows: number, topRow: number): GridWindow {
    const maxTop = Math.max(0, Math.ceil(count / cols) - rows);
    const top = Math.max(0, Math.min(maxTop, topRow));
    const start = top * cols;
    return { start, end: Math.min(count, start + cols * rows), topRow: top };
}

/** 品質的 i18n 鍵（life.works.quality.<品質>） */
export function workQualityKey(q: WorkQuality): string {
    return `life.works.quality.${q}`;
}

/** 新的在前：先比年，再比季，同季以 uid 倒序 */
export function buildWorkRows(works: readonly LifeWork[]): WorkListRow[] {
    return [...works]
        .sort((a, b) => b.createdAt.year - a.createdAt.year || b.createdAt.season - a.createdAt.season || b.uid.localeCompare(a.uid))
        .map((w) => ({
            uid: w.uid,
            name: workDisplayName(w),
            qualityKey: workQualityKey(w.quality),
            year: w.createdAt.year,
            season: w.createdAt.season,
            recipeId: w.recipeId,
            makerId: w.makers[0]?.generalId ?? '',
            skillId: w.makers[0]?.skillId ?? '',
            heirloom: w.heirloom,
        }));
}

/** 上次同步時間的 HH:MM；從沒同步過回 null */
export function formatSyncClock(ts: number | null): string | null {
    if (ts === null) return null;
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
