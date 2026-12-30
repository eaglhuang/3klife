/**
 * AcademySchoolSelectView — 學府選擇畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 列出五所學府（順序同 ACADEMY_SCHOOL_UNLOCK_ORDER），名稱沿用 ui.academy.flow.name.*。
 * 2. 未開放的學府反灰，並列出還差哪些條件（判定全沿用 AcademySchoolUnlock）。
 * 3. 已開放的學府可點選，只回呼 onSelect(academyId)；不碰引擎、不改進度。
 *
 * 不接 AcademyFlowView、Flow 或 LobbyScene；是否真的進入該學府由接線端決定。
 * 所有函式都是純函式：不修改傳入的進度。
 */
import {
    ACADEMY_SCHOOL_UNLOCK_ORDER,
    evaluateAllAcademySchoolUnlocks,
    type AcademySchoolUnlockProgress,
    type AcademyUnlockGap,
} from '../../core/systems/nurture/AcademySchoolUnlock';
import { AcademyId } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowTextLookup } from './AcademyFlowView';

const K = 'ui.academy.schoolselect.';

/** 學府 ID → 語系鍵使用的 slug（與 ui.academy.flow.name.<slug> 對應） */
export const ACADEMY_SCHOOL_SELECT_SLUGS: Readonly<Record<AcademyId, string>> = {
    [AcademyId.YINGCHUAN]: 'yingchuan',
    [AcademyId.YOUZHOU]: 'youzhou',
    [AcademyId.JIANGDONG]: 'jiangdong',
    [AcademyId.LUOYANG]: 'luoyang',
    [AcademyId.LONGZHONG]: 'longzhong',
};

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}status.open`]: '可進入',
    [`${K}status.locked`]: '未開放',
    [`${K}gap.year`]: '需到第 {0} 年（還差 {1} 年）',
    [`${K}gap.fame`]: '名聲需達 {0}（還差 {1}）',
    [`${K}gap.graduated`]: '需已結業 {0} 屆（還差 {1} 屆）',
    [`${K}gapSep`]: '、',
    'ui.academy.flow.name.yingchuan': '潁川書院',
    'ui.academy.flow.name.youzhou': '幽州演武堂',
    'ui.academy.flow.name.jiangdong': '江東督府',
    'ui.academy.flow.name.luoyang': '洛陽太學',
    'ui.academy.flow.name.longzhong': '隆中草廬',
};

/** 單一學府的一列資料 */
export interface AcademySchoolSelectItem {
    readonly academyId: AcademyId;
    readonly nameKey: string;
    readonly open: boolean;
    /** 尚未達成的條件；已開放時為空陣列 */
    readonly gaps: readonly AcademyUnlockGap[];
}

/** 建立選擇資料。不修改傳入的進度。 */
export function buildAcademySchoolSelectModel(
    progress: Readonly<AcademySchoolUnlockProgress>,
): readonly AcademySchoolSelectItem[] {
    return evaluateAllAcademySchoolUnlocks({ ...progress }).map((status) => ({
        academyId: status.academyId,
        nameKey: `ui.academy.flow.name.${ACADEMY_SCHOOL_SELECT_SLUGS[status.academyId]}`,
        open: status.open,
        gaps: status.gaps,
    }));
}

/** 畫面上一列要顯示的內容 */
export interface AcademySchoolSelectRow {
    readonly academyId: AcademyId;
    readonly name: string;
    readonly statusText: string;
    /** 未開放時列出還差的條件（已開放為空字串） */
    readonly reasonText: string;
    /** 是否可點 */
    readonly enabled: boolean;
    /** 是否反灰顯示 */
    readonly grayed: boolean;
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_SCHOOL_SELECT_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

function gapText(lookup: AcademyFlowTextLookup, gap: AcademyUnlockGap): string {
    return textOf(lookup, `${K}gap.${gap.kind}`, gap.required, gap.shortBy);
}

/** 把選擇資料轉成畫面列（文字與可點狀態）。依 ACADEMY_SCHOOL_UNLOCK_ORDER 排序。 */
export function academySchoolSelectRows(
    model: readonly AcademySchoolSelectItem[],
    lookup: AcademyFlowTextLookup,
): AcademySchoolSelectRow[] {
    return ACADEMY_SCHOOL_UNLOCK_ORDER.flatMap((academyId) => {
        const item = model.find((m) => m.academyId === academyId);
        if (item === undefined) return [];
        const reasonText = item.open
            ? ''
            : item.gaps.map((g) => gapText(lookup, g)).join(textOf(lookup, `${K}gapSep`));
        return [{
            academyId: item.academyId,
            name: textOf(lookup, item.nameKey),
            statusText: textOf(lookup, item.open ? `${K}status.open` : `${K}status.locked`),
            reasonText,
            enabled: item.open,
            grayed: !item.open,
        }];
    });
}

/**
 * 點選一所學府。只有存在且已開放的學府才回呼 onSelect(academyId) 並回傳 true；
 * 未開放或不存在不回呼、回傳 false。
 */
export function pickAcademySchool(
    model: readonly AcademySchoolSelectItem[],
    academyId: AcademyId,
    onSelect: (academyId: AcademyId) => void,
): boolean {
    const item = model.find((m) => m.academyId === academyId);
    if (item === undefined || !item.open) return false;
    onSelect(item.academyId);
    return true;
}
