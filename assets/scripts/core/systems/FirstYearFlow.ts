/**
 * FirstYearFlow — 第一年改造的開關與「新流程存檔」判定（工單 first-year-worklist 工項 1；純邏輯，不依賴 cc）
 *
 * - 開關：data/first-year-flow.json 的 firstYearRework（隨包值目前為 true，即開著），或驗收用網址參數 ?firstYear=1（僅預覽模式）。關著時行為與改造前相同。
 * - 新流程存檔判定：存檔有 firstYearRework 標記才算新流程；標記由六少年開局寫入（存檔欄位，存讀保留）。沒有標記一律舊流程，不再看名冊。
 *   唯一例外：空名冊的開場中途（第 1 年第 1 季、沒打過仗、沒有任何進度），走新流程但不寫標記。
 */
import flowData from '../../../resources/data/first-year-flow.json';
import { NEEDS_ACADEMY_FLAG } from './BattleRoster';
import { openingStoryFlagged } from './OpeningStory';

export interface FirstYearFlowConfig {
    firstYearRework: boolean;
    /** 第一年初見新句（core/dialogue/FirstYearMeetLines.ts）；缺欄位視同關 */
    firstYearMeetLines?: boolean;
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

/** 第一年冬天最後一夜的黃巾夜襲；首年目標、通關紀錄、戰後劇情都認這個 id */
export const FIRST_YEAR_WINTER_RAID_ID = 'first-year-winter-raid';

/** 四季 1～4 的冬 */
const WINTER = 4;

/** 秋季黃巾劇情關（encounters.json 帶 firstYearStory 的那一關） */
export const FIRST_YEAR_STORY_STAGE_ID = 'yellow-turban-outskirts';

/**
 * 這一季要先打贏哪一關才能往下走（新流程存檔、第一年）：秋＝黃巾城郊、冬＝夜襲；不用擋回 null。
 * 只看通關紀錄，不加存檔欄位；「有沒有人能上陣」由 GameSession.seasonGateStageId 再判。
 * early（開場故事開著）：黃巾關提前到春天，打贏前春、夏、秋都不能往下走；打贏後秋天不再擋。
 */
export function firstYearSeasonGateStageId(reworkSave: boolean, year: number, season: number, cleared: ReadonlySet<string> | readonly string[], early: boolean = openingStoryFlagged()): string | null {
    if (!reworkSave || year !== 1) return null;
    const id = season === AUTUMN || (early && season < AUTUMN) ? FIRST_YEAR_STORY_STAGE_ID : season === WINTER ? FIRST_YEAR_WINTER_RAID_ID : null;
    return id && !new Set(cleared).has(id) ? id : null;
}

/** 夜襲還沒打贏：新流程存檔、第一年冬。打贏前不能跨年 */
export function firstYearWinterRaidDue(reworkSave: boolean, year: number, season: number, cleared: ReadonlySet<string> | readonly string[]): boolean {
    return reworkSave && year === 1 && season === WINTER && !new Set(cleared).has(FIRST_YEAR_WINTER_RAID_ID);
}

/** 打贏夜襲後的劇情小卡（祖茂是劇情人物，不進名冊與招募池）；看過沿用 storyMeta.seen */
export const FIRST_YEAR_ZUMAO_CARD = {
    id: 'first_year_zumao',
    clueId: 'FY-ZUMAO',
    year: 1,
    season: WINTER,
    generalIds: [] as readonly string[],
    generalId: '',
    titleKey: 'story.first_year.zumao.name',
    bodyKey: 'story.first_year.zumao.narration',
    standInName: '祖茂',
    bodyZh: '祖茂把一個七歲的孩子託付給你，留下紅頭巾，引開追兵，從此下落不明。',
    lineKeys: ['story.first_year.zumao.line1', 'story.first_year.zumao.line2', 'story.first_year.zumao.line3'] as readonly string[],
    lineZh: [
        '這孩子才七歲，跟著我活不成。求你，把孩子養大。',
        '紅頭巾你收著。哪天孩子問起我，再拿出來。',
        '追兵我引開。別回頭，也別等我……天亮了，就往前走。',
    ] as readonly string[],
};

/**
 * 祖茂託付的孩子：看過上面那張卡就入冊。名字建檔時寫進存檔，之後換語言不跟著變。
 * 身世只寫祖茂（不在名冊），不掛到任何少年身上。
 */
/** 祖念／祖晴平常叫玩家「當家的」（定案 12/27）：原本叫爹的親子談話換成這組鍵 */
export const ENTRUSTED_PENDING_TEXT: Readonly<Record<string, string>> = {
    'child.talk.line1.dangjia': '你問孩子最崇拜誰。孩子說：「當家的！……對了，當家的可以借我錢買糖嗎？」',
    'child.talk.line2.dangjia': '孩子說：「老師今天教秤重，我來秤秤你的點心有多重。」你默默把糖罐抱緊。',
    'child.talk.line3.dangjia': '孩子認真地問：「聽說請貴客要跑三趟，那當家的要不要也來我房間三趟，請我出來吃飯？」',
};

/** 主翻譯檔還沒併入時退回繁中 */
export function childLineText(key: string, translated: string): string {
    return translated === key ? ENTRUSTED_PENDING_TEXT[key] ?? key : translated;
}

/** 寫「父子倆」的旁白：祖念／祖晴不顯示 */
const FATHER_AND_SON_KEYS: readonly string[] = ['bloodline.event.y3.resB', 'bloodline.event.y4.resB'];

/** 這個孩子該用哪一句：回空字串＝不顯示 */
export function childLineKeyFor(childId: string, key: string): string {
    if (childId !== FIRST_YEAR_ENTRUSTED_CHILD.id) return key;
    if (FATHER_AND_SON_KEYS.indexOf(key) >= 0) return '';
    return ENTRUSTED_PENDING_TEXT[`${key}.dangjia`] ? `${key}.dangjia` : key;
}

export const FIRST_YEAR_ENTRUSTED_CHILD = {
    id: 'child_first_year_entrusted',
    parentsSummary: '父：祖茂',
    maleNameKey: 'firstYear.zumaoChild.name_male',
    maleNameZh: '祖念',
    femaleNameKey: 'firstYear.zumaoChild.name_female',
    femaleNameZh: '祖晴',
    settledKey: 'firstYear.zumaoChild.settled',
    settledZh: '{0}住下了',
} as const;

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

/** 本場累了、忙著也得上的 id（關卡資料 storyMustFight）：擋住跨年的關不能因為沒人能出戰而卡死 */
export function firstYearStoryMustFightIds(stage: { firstYearStory?: boolean; storyMustFight?: boolean } | null | undefined, reworkSave: boolean): readonly string[] {
    return stage?.storyMustFight === true ? firstYearStoryExemptIds(stage, reworkSave) : [];
}

/** 本場要套的關卡保護：只給新流程存檔的劇情關；其餘回 null。出戰盟軍、戰場規則、極速決戰共用這個判定 */
export function firstYearStageProtection<P>(
    stage: { firstYearStory?: boolean; protection?: P } | null | undefined, reworkSave: boolean,
): P | null {
    return reworkSave && isFirstYearStoryStage(stage) ? stage?.protection ?? null : null;
}

/** 輸過就把城寨加厚：base＋每敗加值×敗場，不超過上限；沒設這兩欄的保護原樣回傳 */
export function protectionAfterLosses<P extends { playerFortressHp?: number; playerFortressHpPerLoss?: number; playerFortressHpCap?: number }>(
    protection: P | null, losses: number,
): P | null {
    const { playerFortressHp: base, playerFortressHpPerLoss: step, playerFortressHpCap: cap } = protection ?? {};
    if (!protection || base === undefined || !step || cap === undefined || losses <= 0) return protection;
    return { ...protection, playerFortressHp: Math.min(cap, base + step * Math.floor(losses)) };
}

/** 這個存檔看得到的關卡：劇情關只給新流程存檔；讀 data/encounters 做清單的地方都要過這一層 */
export function visibleStages<T extends { firstYearStory?: boolean }>(stages: readonly T[], reworkSave: boolean): T[] {
    return stages.filter((stage) => reworkSave || !isFirstYearStoryStage(stage));
}

/**
 * 大廳挑「當前關卡」用的清單：新流程打贏劇情關之前，第一年春夏挑不到它，秋季起只剩它（敗北可重打；拖過第一年也一樣，才不會卡住）。
 * 打贏後、舊存檔、開關關都原樣回傳。
 * 冬夜襲（FIRST_YEAR_WINTER_RAID_ID）只在第一年冬、還沒打贏時出現，而且只回它；其他時候一律挑不到。
 */
export function firstYearCurrentStages<T extends { id: string; firstYearStory?: boolean }>(
    all: readonly T[], reworkSave: boolean, year: number, season: number, cleared: ReadonlySet<string>, early: boolean = openingStoryFlagged(),
): readonly T[] {
    const raid = all.find((stage) => stage.id === FIRST_YEAR_WINTER_RAID_ID);
    if (raid && firstYearWinterRaidDue(reworkSave, year, season, cleared)) return [raid];
    const stages = raid ? all.filter((stage) => stage !== raid) : all;
    const story = reworkSave ? stages.find((stage) => isFirstYearStoryStage(stage) && !cleared.has(stage.id)) : undefined;
    if (!story) return stages;
    return year === 1 && season < AUTUMN && !early ? stages.filter((stage) => stage !== story) : [story];
}

/** 這一關不必學府結業就能出戰的 id：只有新流程存檔打劇情關時是六少年，其餘一律沒有 */
export function firstYearStoryExemptIds(stage: { firstYearStory?: boolean } | null | undefined, reworkSave: boolean): readonly string[] {
    return reworkSave && isFirstYearStoryStage(stage) ? active.youthIds : [];
}

/**
 * 劇情關的帶隊：指定主將是能出戰的武力型就用他；否則依 leadId、martialLeadIds 找能出戰的武力型，
 * 再退到任何能出戰的人。都不行也只回名冊內的人（或 leadId），不退回關卡寫死的主將。
 */
export function firstYearStoryLeadId(
    lead: string | null, rosterIds: readonly string[], canDeploy: (id: string) => boolean, stageLead?: string,
): string {
    const { leadId, martialLeadIds } = active;
    // 關卡指定帶隊（storyLeadId）能出戰就用他
    if (stageLead && rosterIds.includes(stageLead) && canDeploy(stageLead)) return stageLead;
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
