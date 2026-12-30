/**
 * AcademyFinalAllocView.ts — 學府期末加點與奧義畫面狀態（PROG-2-12507）
 *
 * 純函式：把期末分配狀態與奧義結果轉成畫面要顯示的列、按鈕可否按、文字鍵。
 * 畫面元件只要照 rows 畫五列「名稱／原值→新值／－＋」，下方顯示奧義卡。
 */
import {
    FINAL_ALLOC_PER_STAT_CAP,
    FINAL_ALLOC_STAT_KEYS,
    applyFinalAlloc,
    canAddPoint,
    canRemovePoint,
    remainingPointsOf,
    type AcademyFinalAllocState,
    type AcademyOugiResult,
} from '../../core/systems/nurture/AcademyFinalAllocation';
import type { AcademyStatKey, AcademyStats } from '../../core/systems/nurture/AcademyTypes';

export interface AcademyFinalAllocRow {
    readonly key: AcademyStatKey;
    readonly labelKey: string;
    readonly before: number;
    readonly after: number;
    readonly added: number;
    readonly cap: number;
    readonly canAdd: boolean;
    readonly canRemove: boolean;
}

export interface AcademyFinalAllocViewState {
    readonly titleKey: string;
    readonly remainingKey: string;
    readonly remainingParams: { remaining: number; total: number };
    readonly rows: readonly AcademyFinalAllocRow[];
    readonly ougiTitleKey: string;
    readonly ougiTextKey: string;
    readonly ougiParams: { skillId: string };
    readonly confirmKey: string;
    readonly resetKey: string;
    /** 還有點沒分完時，確認鈕要先跳提醒 */
    readonly warnUnspent: boolean;
}

const PREFIX = 'ui.academy.finalalloc';

export function buildAcademyFinalAllocViewState(
    stats: AcademyStats,
    state: AcademyFinalAllocState,
    ougi: AcademyOugiResult,
): AcademyFinalAllocViewState {
    const after = applyFinalAlloc(stats, state);
    const rows = FINAL_ALLOC_STAT_KEYS.map((key) => ({
        key,
        labelKey: `ui.nurture.stat.${key}`,
        before: stats[key] ?? 0,
        after: after[key],
        added: after[key] - (stats[key] ?? 0),
        cap: FINAL_ALLOC_PER_STAT_CAP,
        canAdd: canAddPoint(state, key),
        canRemove: canRemovePoint(state, key),
    }));
    const remaining = remainingPointsOf(state);
    const ougiTextKey = ougi.unlocked
        ? `${PREFIX}.ougi.${ougi.kind}`
        : `${PREFIX}.ougi.locked_${ougi.reason ?? 'grade_too_low'}`;
    return {
        titleKey: `${PREFIX}.title`,
        remainingKey: `${PREFIX}.remaining`,
        remainingParams: { remaining, total: state.totalPoints },
        rows,
        ougiTitleKey: 'ui.ultimate.label',
        ougiTextKey,
        ougiParams: { skillId: ougi.skillId ?? '' },
        confirmKey: `${PREFIX}.confirm`,
        resetKey: `${PREFIX}.reset`,
        warnUnspent: remaining > 0,
    };
}

/** 本題新增的文字鍵（測試核對四語）；五維名稱沿用 ui.nurture.stat.*，奧義標題沿用 ui.ultimate.label */
export const ACADEMY_FINAL_ALLOC_I18N_KEYS: readonly string[] = [
    `${PREFIX}.title`,
    `${PREFIX}.remaining`,
    `${PREFIX}.ougi.innate_upgrade`,
    `${PREFIX}.ougi.exclusive_skill`,
    `${PREFIX}.ougi.locked_grade_too_low`,
    `${PREFIX}.ougi.locked_no_skill`,
    `${PREFIX}.confirm`,
    `${PREFIX}.reset`,
];
