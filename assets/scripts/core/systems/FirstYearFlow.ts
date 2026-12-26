/**
 * FirstYearFlow — 第一年改造的開關與「新流程存檔」判定（工單 first-year-worklist 工項 1；純邏輯，不依賴 cc）
 *
 * - 開關預設關；data/first-year-flow.json 的 firstYearRework，或驗收用網址參數 ?firstYear=1（僅預覽模式）。關著時行為與改造前相同。
 * - 不加存檔欄位：新流程開局的名冊有兩位以上「帶未結業旗標的六少年」。舊流程開局最多送一位少年，不會誤判；
 *   學府結業只寫 academyGradSettled、旗標留著，所以念完書後仍認得出來。
 */
import flowData from '../../../resources/data/first-year-flow.json';
import { NEEDS_ACADEMY_FLAG } from './BattleRoster';

export interface FirstYearFlowConfig {
    firstYearRework: boolean;
    /** 第一年跟著主公的六位少年（武將 id，順序即入冊順序） */
    youthIds: readonly string[];
    /** 預設帶隊（須在 youthIds 內） */
    leadId: string;
}

const SHIPPED = flowData as FirstYearFlowConfig;
let active: FirstYearFlowConfig = SHIPPED;

/** 覆寫設定（測試、日後熱更）；傳 null 還原成隨包設定 */
export function configureFirstYearFlow(raw: Partial<FirstYearFlowConfig> | null): void {
    active = raw ? { ...SHIPPED, ...raw } : SHIPPED;
}

export function firstYearFlowConfig(): FirstYearFlowConfig {
    return active;
}

/** 網址參數 ?firstYear=1 只給預覽模式；公開版一律忽略。core 不依賴 cc，PREVIEW 由 ui/scenes/FirstYearEntry 傳入 */
export function resolveFirstYearPreview(isPreview: boolean, search: string | null | undefined): boolean {
    if (isPreview !== true || !search) return false;
    return new URLSearchParams(search).get('firstYear') === '1';
}

let previewOn = false;

export function setFirstYearPreview(on: boolean): void {
    previewOn = on;
}

export function isFirstYearReworkOn(): boolean {
    return active.firstYearRework === true || previewOn;
}

/** 名冊是新流程開出來的（只看名冊，不看開關） */
export function isSixYouthRoster(roster: readonly { id: string; hiddenFlags?: readonly string[] }[]): boolean {
    const ids = active.youthIds;
    return roster.filter((g) => ids.includes(g.id) && !!g.hiddenFlags?.includes(NEEDS_ACADEMY_FLAG)).length >= 2;
}
