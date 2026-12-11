// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列；G06 學識點顯示、G07 師承提示
/**
 * AcademyPointsViewModel — 修業畫面與結算要顯示的學識點、師承提示欄位（純函式，不依賴 cc）。
 *
 * 只讀快照，不改任何資料；缺欄的舊快照一律當 0 點、沒有提示。
 * Unity 對照：像 Presenter 前的一層 DTO，View 拿到就能直接排版。
 */
import { hintLevelFor } from './AcademyHintSource';
import { readSnapshotKnowledgeLedger } from './AcademyKnowledgeLedger';
import { hintDiscountPct } from './AcademySkillPointLedger';
import type { AcademyStateSnapshot } from './AcademyTypes';

export interface AcademyHintRow {
    tacticId: string;
    /** 提示級數 1～5 */
    level: number;
    /** 學費折扣百分比（10 代表便宜一成） */
    discountPct: number;
}

export interface AcademySessionPointsFields {
    /** 目前可用學識點 */
    pointsBalance: number;
    /** 已拿到提示的戰法，依入學時的候選順序 */
    hints: AcademyHintRow[];
}

export interface AcademySettlePointsFields {
    pointsBefore: number;
    pointsAfter: number;
    /** 這一步新增提示次數的戰法（級數為結算後） */
    hintsGained: AcademyHintRow[];
}

type PointsSource = Readonly<Pick<AcademyStateSnapshot, 'knowledgeLedger' | 'academyPoints' | 'academyPointsMigrated' | 'academyHintCandidates' | 'academyHintCounts'>>;

function hintRows(snapshot: PointsSource): AcademyHintRow[] {
    const counts = snapshot.academyHintCounts ?? {};
    const rows: AcademyHintRow[] = [];
    for (const tacticId of snapshot.academyHintCandidates ?? []) {
        const level = hintLevelFor(counts, tacticId);
        if (level > 0) rows.push({ tacticId, level, discountPct: hintDiscountPct(level) });
    }
    return rows;
}

export function academySessionPointsFields(snapshot: PointsSource): AcademySessionPointsFields {
    return { pointsBalance: readSnapshotKnowledgeLedger(snapshot).balance, hints: hintRows(snapshot) };
}

export function academySettlePointsFields(prev: PointsSource, next: PointsSource): AcademySettlePointsFields {
    const before = prev.academyHintCounts ?? {};
    const after = next.academyHintCounts ?? {};
    return {
        pointsBefore: readSnapshotKnowledgeLedger(prev).balance,
        pointsAfter: readSnapshotKnowledgeLedger(next).balance,
        hintsGained: hintRows(next).filter((row) => (after[row.tacticId] ?? 0) > (before[row.tacticId] ?? 0)),
    };
}
