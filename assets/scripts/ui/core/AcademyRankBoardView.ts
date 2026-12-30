// @spec-source → 學府結業風雲榜（A11 紀錄 PROG-2-11619、結算寫入 PROG-2-11687）；畫面 PROG-2-11703
/**
 * AcademyRankBoardView — 學府結業風雲榜畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 收集「學府結業紀錄」（AcademyRankingRecord）：依屆次由新到舊，同屆依評級 S→A→B→C、再依武將 id 排序。
 * 2. 學府分頁：五所學府各一個分頁，預設選第一所有紀錄的學府；切換只改選取值，不改紀錄。
 * 3. 輸出 AcademyFlowViewState，節點 id 由 academy-rankboard 版面定義，文字全部走語系鍵（四語系）。
 *
 * 不寫入任何存檔、不改風雲榜帳本；接線（Flow、LobbyScene）另案處理。
 * 所有函式都是純函式：不修改傳入的紀錄陣列。
 */
import type { AcademyGrade } from '../../core/systems/nurture/AcademyGraduation';
import { academyNameKeyOf } from '../../core/systems/nurture/AcademyGraduationWire';
import type { AcademyRankingRecord } from '../../core/systems/nurture/AcademyRankingRecord';
import { AcademyId } from '../../core/systems/nurture/AcademyTypes';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

const K = 'ui.academy.rankboard.';

/** 評級由高到低的排序（同屆內排序用） */
export const ACADEMY_RANK_BOARD_GRADE_ORDER: readonly AcademyGrade[] = ['S', 'A', 'B', 'C'];

/** 學府分頁順序（與 AcademyId 定義順序一致） */
export const ACADEMY_RANK_BOARD_TAB_IDS: readonly AcademyId[] = [
    AcademyId.YINGCHUAN,
    AcademyId.YOUZHOU,
    AcademyId.JIANGDONG,
    AcademyId.LUOYANG,
    AcademyId.LONGZHONG,
];

/** 列表最多同時顯示的列數（版面固定槽位） */
export const ACADEMY_RANK_BOARD_ROW_SLOTS = 12;

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_RANK_BOARD_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '學府結業風雲榜',
    [`${K}row`]: '第 {0} 屆　{1}　{2}　因子 {3} 顆',
    [`${K}grade.S`]: 'S 級',
    [`${K}grade.A`]: 'A 級',
    [`${K}grade.B`]: 'B 級',
    [`${K}grade.C`]: 'C 級',
    [`${K}empty`]: '這所學府還沒有結業紀錄',
    [`${K}more`]: '還有 {0} 筆未顯示',
    [`${K}close`]: '返回',
    'ui.academy.flow.name.yingchuan': '潁川書院',
    'ui.academy.flow.name.youzhou': '幽州演武堂',
    'ui.academy.flow.name.jiangdong': '江東督府',
    'ui.academy.flow.name.luoyang': '洛陽太學',
    'ui.academy.flow.name.longzhong': '隆中草廬',
};

export interface AcademyRankBoardEntry {
    readonly generalId: string;
    readonly year: number;
    readonly academyId: AcademyId;
    readonly grade: AcademyGrade;
    readonly factorCount: number;
}

export interface AcademyRankBoardTab {
    readonly academyId: AcademyId;
    /** 學府名稱的語系鍵 */
    readonly nameKey: string;
    /** 此學府的結業紀錄筆數 */
    readonly count: number;
}

export interface AcademyRankBoardModel {
    readonly tabs: readonly AcademyRankBoardTab[];
    readonly selected: AcademyId;
    /** 選取學府的列，已排序（屆次新到舊、評級高到低、武將 id 升冪） */
    readonly entries: readonly AcademyRankBoardEntry[];
}

export interface AcademyRankBoardOptions {
    /** 指定要選的學府；沒給或該學府沒有紀錄時，改選第一所有紀錄的學府（都沒有則選第一分頁） */
    readonly selectedAcademyId?: AcademyId;
    /** 武將 id 轉顯示名；沒給則直接顯示 id */
    readonly generalNameOf?: (generalId: string) => string;
}

function gradeRank(grade: AcademyGrade): number {
    const idx = ACADEMY_RANK_BOARD_GRADE_ORDER.indexOf(grade);
    return idx === -1 ? ACADEMY_RANK_BOARD_GRADE_ORDER.length : idx;
}

function toEntry(record: Readonly<AcademyRankingRecord>): AcademyRankBoardEntry {
    return {
        generalId: record.generalId,
        year: record.year,
        academyId: record.academyId,
        grade: record.grade,
        factorCount: record.factors.length,
    };
}

/** 依屆次新到舊、評級高到低、武將 id 升冪排序；回傳新陣列，不改傳入的紀錄 */
export function sortAcademyRankBoardEntries(entries: readonly AcademyRankBoardEntry[]): AcademyRankBoardEntry[] {
    return [...entries].sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        const g = gradeRank(a.grade) - gradeRank(b.grade);
        if (g !== 0) return g;
        return a.generalId < b.generalId ? -1 : a.generalId > b.generalId ? 1 : 0;
    });
}

/** 建立風雲榜資料：分頁（五所學府與各自筆數）加上選取學府的排序列。 */
export function buildAcademyRankBoardModel(
    records: readonly Readonly<AcademyRankingRecord>[],
    options: AcademyRankBoardOptions = {},
): AcademyRankBoardModel {
    const all = records.map(toEntry);
    const tabs: AcademyRankBoardTab[] = ACADEMY_RANK_BOARD_TAB_IDS.map((academyId) => ({
        academyId,
        nameKey: academyNameKeyOf(academyId),
        count: all.filter((e) => e.academyId === academyId).length,
    }));

    const hasRecords = (id: AcademyId): boolean => tabs.some((t) => t.academyId === id && t.count > 0);
    let selected: AcademyId = ACADEMY_RANK_BOARD_TAB_IDS[0];
    if (options.selectedAcademyId !== undefined && hasRecords(options.selectedAcademyId)) {
        selected = options.selectedAcademyId;
    } else {
        const firstWithRecords = tabs.find((t) => t.count > 0);
        if (firstWithRecords !== undefined) selected = firstWithRecords.academyId;
    }

    const entries = sortAcademyRankBoardEntries(all.filter((e) => e.academyId === selected));
    return { tabs, selected, entries };
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_RANK_BOARD_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 把風雲榜資料轉成畫面節點內容（文字、顯示、可點）。 */
export function academyRankBoardView(
    model: Readonly<AcademyRankBoardModel>,
    lookup: AcademyFlowTextLookup,
    options: AcademyRankBoardOptions = {},
): AcademyFlowViewState {
    const nameOf = options.generalNameOf ?? ((id: string) => id);
    const texts: Record<string, string> = {
        rankBoardTitle: textOf(lookup, `${K}title`),
        rankBoardCloseLabel: textOf(lookup, `${K}close`),
        rankBoardEmpty: model.entries.length === 0 ? textOf(lookup, `${K}empty`) : '',
    };
    const actives: Record<string, boolean> = { rankBoardEmpty: model.entries.length === 0 };
    const enabled: Record<string, boolean> = { rankBoardClose: true };

    model.tabs.forEach((tab, i) => {
        texts[`rankBoardTab${i}`] = textOf(lookup, tab.nameKey);
        actives[`rankBoardTab${i}`] = true;
        enabled[`rankBoardTab${i}`] = tab.count > 0;
        actives[`rankBoardTabSelected${i}`] = tab.academyId === model.selected;
    });

    for (let i = 0; i < ACADEMY_RANK_BOARD_ROW_SLOTS; i++) {
        const entry = model.entries[i];
        const present = entry !== undefined;
        texts[`rankBoardRow${i}`] = present
            ? textOf(
                  lookup,
                  `${K}row`,
                  entry.year,
                  textOf(lookup, `${K}grade.${entry.grade}`),
                  nameOf(entry.generalId),
                  entry.factorCount,
              )
            : '';
        actives[`rankBoardRow${i}`] = present;
    }

    const overflow = model.entries.length - ACADEMY_RANK_BOARD_ROW_SLOTS;
    texts.rankBoardMore = overflow > 0 ? textOf(lookup, `${K}more`, overflow) : '';
    actives.rankBoardMore = overflow > 0;

    return { texts, actives, enabled };
}

/**
 * 點選學府分頁。只有存在且有紀錄的分頁才回呼 onPick(academyId) 並回傳 true；
 * 沒有紀錄或不存在的分頁不回呼、回傳 false。不改紀錄。
 */
export function pickAcademyRankBoardTab(
    model: Readonly<AcademyRankBoardModel>,
    tabIndex: number,
    onPick: (academyId: AcademyId) => void,
): boolean {
    const tab = model.tabs[tabIndex];
    if (tab === undefined || tab.count === 0) return false;
    onPick(tab.academyId);
    return true;
}
