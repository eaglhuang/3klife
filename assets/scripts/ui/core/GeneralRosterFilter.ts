/**
 * GeneralRosterFilter — 名冊篩選鈕（全部／可出戰／學府中或有任務／欠薪或快離職／有空格沒裝虎符）的純邏輯（不依賴 cc）。
 *
 * 每一鈕的判定都借用既有函式，這裡不另寫規則：
 * - 可出戰：GameSession.checkSortieDeployable（GameSession.ts:11474）
 * - 忙碌中（原「學府中或有任務」）：GameSession.isAcademyStudent（:3403）、occupancyHost.service.query（:3398，讀全部占用：
 *   學府、任務、太守府、派遣、傭兵、待產；歷練 expedition 讀取器尚回空陣列，所以目前不會命中）
 * - 欠薪或快離職：arrearsBadgeView（core/economy/PayrollStatusView.ts:94），沿用個人欠薪徽章的 visible
 * - 有空格沒裝虎符：equippedTalismanSlot（core/systems/TalismanSlotView.ts:18）回 EMPTY
 *
 * 旗標 ROSTER_CHIP_FILTER_DEFAULT_ON 預設 false：關閉時名冊不建篩選列、排序與篩選行為與原本完全相同。
 */
import type { SeasonPayrollConfig } from '../../core/economy/SeasonPayrollRule';
import { arrearsBadgeView, type PayrollStatusUiParams } from '../../core/economy/PayrollStatusView';
import type { InventoryViews } from '../../core/systems/InventoryProjection';
import { equippedTalismanSlot } from '../../core/systems/TalismanSlotView';
import { estimateTextWidth } from './PremiumKitLogic';

/** 篩選列預設旗標；false 時名冊完全不走這條路徑 */
export const ROSTER_CHIP_FILTER_DEFAULT_ON = false;

/** 篩選列高度（設計單位）；開啟時欄頭列與名冊各往下讓出這一段 */
export const ROSTER_CHIP_ROW_HEIGHT = 96;
export const ROSTER_CHIP_GAP = 8;
/** kit 的按鈕最小觸控高（css px）與字級下限（css px），與 ui/kit/UiKitLogic 的 UI_KIT 同值 */
const KIT_TOUCH_CSS = 44;
const KIT_MIN_FONT_CSS = 12;
const KIT_BUTTON_PAD_CSS = 24;
/** 最長的篩選鈕文字（人數取兩位）；單排時要能在字級下限下放進一行 */
export const ROSTER_CHIP_LONGEST_TEXT = '有空格沒裝虎符 12';

export type RosterChipId = 'all' | 'sortie' | 'academyOrMission' | 'arrearsOrLeaving' | 'emptyTally';

export const ROSTER_CHIP_IDS: readonly RosterChipId[] = ['all', 'sortie', 'academyOrMission', 'arrearsOrLeaving', 'emptyTally'];

/** 單一武將在各篩選鈕下的判定結果 */
export interface RosterChipFacts {
    readonly sortieEligible: boolean;
    readonly academyOrMission: boolean;
    readonly payrollBadge: boolean;
    readonly tallySlotEmpty: boolean;
}

/** 名冊篩選需要的既有狀態來源（GameSession 以結構型別對應，測試用雙胞胎只需實作這些成員） */
export interface RosterFactsSource {
    checkSortieDeployable(generalId: string): { eligible: boolean };
    isAcademyStudent(generalId: string): boolean;
    occupiedGeneralIds(): ReadonlySet<string>;
    hallBusyGeneralIds(): readonly string[];
    readonly payrollPayees: readonly { id: string; arrears: number; warned: boolean; loyalty: number }[];
    readonly inventoryViews: InventoryViews;
    /** 有的話讀全部占用（GameSession.occupancyHost.service.query，唯讀）；沒有就只看上面兩組 */
    readonly occupancyHost?: { service: { query(personId: string): readonly { kind: string }[] } };
}

/** 欠薪判定所需的設定（season-payroll 與 payroll-status-ui 兩份 JSON） */
export interface RosterPayrollRules {
    readonly config: SeasonPayrollConfig;
    readonly params: PayrollStatusUiParams;
}

export function rosterChipMatches(chip: RosterChipId, facts: RosterChipFacts): boolean {
    switch (chip) {
        case 'sortie': return facts.sortieEligible;
        case 'academyOrMission': return facts.academyOrMission;
        case 'arrearsOrLeaving': return facts.payrollBadge;
        case 'emptyTally': return facts.tallySlotEmpty;
        case 'all':
        default: return true;
    }
}

/** 只篩選、不改順序：回傳的陣列保留輸入的原順序，排序由呼叫端在篩選後套用 */
export function filterRosterByChip<T extends { id: string }>(
    list: readonly T[],
    chip: RosterChipId,
    factsOf: (general: T) => RosterChipFacts,
): T[] {
    if (chip === 'all') return list.slice();
    return list.filter((general) => rosterChipMatches(chip, factsOf(general)));
}

/** 每顆篩選鈕的人數（以同一批輸入計） */
export function rosterChipCounts<T extends { id: string }>(
    list: readonly T[],
    factsOf: (general: T) => RosterChipFacts,
): Record<RosterChipId, number> {
    const counts: Record<RosterChipId, number> = { all: list.length, sortie: 0, academyOrMission: 0, arrearsOrLeaving: 0, emptyTally: 0 };
    for (const general of list) {
        const facts = factsOf(general);
        for (const chip of ROSTER_CHIP_IDS) {
            if (chip !== 'all' && rosterChipMatches(chip, facts)) counts[chip] += 1;
        }
    }
    return counts;
}

/**
 * 建立武將事實查詢。欠薪規則缺設定（rules 為 null）時欠薪鈕一律不命中，其餘照常。
 * 查詢表在建立時一次算好，同一輪排序與計數不重複掃描存檔。
 */
export function rosterFactsOf(source: RosterFactsSource, rules: RosterPayrollRules | null): (generalId: string) => RosterChipFacts {
    const academyBusy = source.occupiedGeneralIds();
    const missionBusy = new Set(source.hallBusyGeneralIds());
    const occupancy = source.occupancyHost?.service;
    const payees = new Map(source.payrollPayees.map((p) => [p.id, p] as const));
    return (generalId: string): RosterChipFacts => {
        const payee = payees.get(generalId);
        // homeWar 只是「母國開戰扣過心情」的記號，人照常可出征，不算忙碌
        const busyElsewhere = occupancy ? occupancy.query(generalId).some((r) => r.kind !== 'homeWar') : false;
        return {
            sortieEligible: source.checkSortieDeployable(generalId).eligible,
            academyOrMission: source.isAcademyStudent(generalId) || academyBusy.has(generalId) || missionBusy.has(generalId) || busyElsewhere,
            payrollBadge: !!payee && !!rules && arrearsBadgeView(payee, rules.config, rules.params).visible,
            tallySlotEmpty: equippedTalismanSlot(source.inventoryViews, generalId).state === 'EMPTY',
        };
    };
}

/** 篩選列的水平切分：每顆鈕的中心 x 與寬度（以列中心為原點） */
export function rosterChipSlots(rowWidth: number, count: number, gap = ROSTER_CHIP_GAP): { x: number; width: number }[] {
    if (count <= 0) return [];
    const width = Math.max(0, (rowWidth - gap * (count - 1)) / count);
    const left = -rowWidth / 2 + width / 2;
    return Array.from({ length: count }, (_, i) => ({ x: left + i * (width + gap), width }));
}

/**
 * 篩選列的排法（設計單位）：kit 的按鈕最矮 44 css，字級不低於 12 css。
 * 單排時每顆鈕的文字（扣掉 kit 內距）若放不進一行最長字串，改兩排（每排約一半）。
 * height 是整列高，呼叫端用它設列高與名冊讓出的高度。
 */
export interface RosterChipGrid {
    readonly rows: number;
    readonly chipHeight: number;
    readonly height: number;
    readonly slots: readonly { x: number; y: number; width: number }[];
}

export function rosterChipGrid(rowWidth: number, count: number, cssScale: number, gap = ROSTER_CHIP_GAP): RosterChipGrid {
    const css = Math.max(0.01, cssScale);
    const chipHeight = Math.max(ROSTER_CHIP_ROW_HEIGHT, KIT_TOUCH_CSS / css);
    const minFont = Math.ceil(KIT_MIN_FONT_CSS / css);
    const oneRowWidth = (rowWidth - gap * (count - 1)) / Math.max(1, count);
    const fitsOneLine = oneRowWidth - KIT_BUTTON_PAD_CSS / css >= estimateTextWidth(ROSTER_CHIP_LONGEST_TEXT, minFont);
    const rows = count <= 0 ? 0 : fitsOneLine ? 1 : 2;
    const perRow = rows === 0 ? 0 : Math.ceil(count / rows);
    const height = rows === 0 ? 0 : rows * chipHeight + (rows - 1) * gap;
    const slots: { x: number; y: number; width: number }[] = [];
    for (let r = 0; r < rows; r++) {
        // 每顆同寬（以整排的排數算），不足一排的那排置中
        const inRow = Math.min(perRow, count - r * perRow);
        const width = Math.max(0, (rowWidth - gap * (perRow - 1)) / perRow);
        const span = inRow * width + (inRow - 1) * gap;
        const y = height / 2 - chipHeight / 2 - r * (chipHeight + gap);
        for (let c = 0; c < inRow; c++) {
            slots.push({ x: -span / 2 + width / 2 + c * (width + gap), y, width });
        }
    }
    return { rows, chipHeight, height, slots };
}
