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
        }));
}

/** 上次同步時間的 HH:MM；從沒同步過回 null */
export function formatSyncClock(ts: number | null): string | null {
    if (ts === null) return null;
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
