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
    /** 黃巾劇情戰可帶隊的武力型少年（須在 youthIds 內） */
    martialLeadIds: readonly string[];
}

/** 四季 1～4 的秋 */
const AUTUMN = 3;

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

/** 劇情關：關卡資料帶新流程標記（encounters.json 的 firstYearStory，不是存檔欄位） */
export function isFirstYearStoryStage(stage: { firstYearStory?: boolean } | null | undefined): boolean {
    return stage?.firstYearStory === true;
}

/**
 * 本場出征帳本的軍糧：新流程存檔打劇情關且不足關卡下限時補到下限，其餘原樣。
 * 只改帳本、不入庫：不加存檔欄位就擋不住「補了→拿去兌換→再補」，帳本用則戰後只會扣糧，不會憑空增加。
 */
export function firstYearSortieFood(
    food: number, stage: { firstYearStory?: boolean; sortieFoodFloor?: number } | null | undefined, reworkSave: boolean,
): number {
    return reworkSave && isFirstYearStoryStage(stage) ? Math.max(food, stage?.sortieFoodFloor ?? 0) : food;
}

/** 本場要套的關卡保護：只給新流程存檔的劇情關；其餘回 null。出戰盟軍、戰場規則、極速決戰共用這個判定 */
export function firstYearStageProtection<P>(
    stage: { firstYearStory?: boolean; protection?: P } | null | undefined, reworkSave: boolean,
): P | null {
    return reworkSave && isFirstYearStoryStage(stage) ? stage?.protection ?? null : null;
}

/** 這個存檔看得到的關卡：劇情關只給新流程存檔；讀 data/encounters 做清單的地方都要過這一層 */
export function visibleStages<T extends { firstYearStory?: boolean }>(stages: readonly T[], reworkSave: boolean): T[] {
    return stages.filter((stage) => reworkSave || !isFirstYearStoryStage(stage));
}

/**
 * 大廳挑「當前關卡」用的清單：新流程打贏劇情關之前，第一年春夏挑不到它，秋季起只剩它（敗北可重打；拖過第一年也一樣，才不會卡住）。
 * 打贏後、舊存檔、開關關都原樣回傳。
 */
export function firstYearCurrentStages<T extends { id: string; firstYearStory?: boolean }>(
    stages: readonly T[], reworkSave: boolean, year: number, season: number, cleared: ReadonlySet<string>,
): readonly T[] {
    const story = reworkSave ? stages.find((stage) => isFirstYearStoryStage(stage) && !cleared.has(stage.id)) : undefined;
    if (!story) return stages;
    return year === 1 && season < AUTUMN ? stages.filter((stage) => stage !== story) : [story];
}

/** 這一關不必學府結業就能出戰的 id：只有新流程存檔打劇情關時是六少年，其餘一律沒有 */
export function firstYearStoryExemptIds(stage: { firstYearStory?: boolean } | null | undefined, reworkSave: boolean): readonly string[] {
    return reworkSave && isFirstYearStoryStage(stage) ? active.youthIds : [];
}

/**
 * 劇情關的帶隊：指定主將是能出戰的武力型就用他；否則依 leadId、martialLeadIds 找能出戰的武力型，
 * 再退到任何能出戰的人。都不行也只回名冊內的人（或 leadId），不退回關卡寫死的主將。
 */
export function firstYearStoryLeadId(lead: string | null, rosterIds: readonly string[], canDeploy: (id: string) => boolean): string {
    const { leadId, martialLeadIds } = active;
    if (lead && martialLeadIds.includes(lead) && canDeploy(lead)) return lead;
    return [leadId, ...martialLeadIds].find(canDeploy)
        ?? (lead && canDeploy(lead) ? lead : undefined)
        ?? rosterIds.find(canDeploy)
        ?? firstYearAbsentLeadId(lead, rosterIds);
}

/** 沒有任何人能出戰時的退路：原主將 → 預設帶隊 → 名冊第一位 → leadId */
export function firstYearAbsentLeadId(lead: string | null, rosterIds: readonly string[]): string {
    const { leadId } = active;
    return [lead, leadId].find((id): id is string => !!id && rosterIds.includes(id)) ?? rosterIds[0] ?? leadId;
}
