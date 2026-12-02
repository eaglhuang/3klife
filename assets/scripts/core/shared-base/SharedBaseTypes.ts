// @spec-source → 包17 實作拆卡「第 0 波／共用基底」；介面契約見 docs/shared-base/INTERFACE-CONTRACT.md
/**
 * SharedBaseTypes — 共用基底的純型別層（不依賴 cc、不含玩法）。
 *
 * 只收斂四個系統（生活技能、傳承、學府、私塾）共用的概念：
 *   - 領域識別（SharedBaseDomain）
 *   - 存檔保留鍵（SHARED_BASE_SAVE_KEYS）：各領域只能用自己的根鍵
 *   - 占用狀態、道具、獎勵、事件的型別與結果碼
 * 已存在的模組型別一律以 type-only re-export 對齊，不重造、不產生執行期依賴。
 */

// ---------------------------------------------------------------------------
// 領域識別
// ---------------------------------------------------------------------------

export const SHARED_BASE_DOMAINS = ['lifeSkill', 'lineage', 'academy', 'privateTutoring'] as const;
export type SharedBaseDomain = typeof SHARED_BASE_DOMAINS[number];

// ---------------------------------------------------------------------------
// 存檔保留鍵
// 規則：新欄位只能掛在自己領域的根鍵下；舊鍵名不得改名（改名要走遷移）。
// 標註 existing 者已存在於 master；標註 proposed 者為本契約預留，尚未有實作。
// ---------------------------------------------------------------------------

export const SHARED_BASE_SAVE_KEYS = {
    /** existing：生活技能經驗表（以武將 id 為鍵；保留子鍵 lifeWorks，見 LifeWorks.ts） */
    lifeSkills: 'lifeSkills',
    /** existing：生活作品（LifeWorks.ts 的 LIFE_WORKS_SAVE_KEY） */
    lifeWorks: 'lifeWorks',
    /** proposed：每位武將每季練習次數（P17-02） */
    lifeSkillPracticeQuota: 'lifeSkillPracticeQuota',
    /** proposed：進階肉鴿三回合進度（P17-04） */
    lifeSkillRoguelike: 'lifeSkillRoguelike',
    /** proposed：私塾班級與學生狀態（P17-12a） */
    privateTutoring: 'privateTutoring',
    /** proposed：友誼稀疏表，只存與我方接觸過的配對（P17-12c） */
    friendshipSparse: 'friendshipSparse',
} as const;

export type SharedBaseSaveKey = typeof SHARED_BASE_SAVE_KEYS[keyof typeof SHARED_BASE_SAVE_KEYS];

// ---------------------------------------------------------------------------
// 結果碼
// ---------------------------------------------------------------------------

export type SharedBaseResultCode =
    | 'ok'
    | 'refused'        // 規則拒絕（例：已被占用）
    | 'notFound'       // 武將／道具／技能不存在
    | 'invalidInput'   // 參數不合法
    | 'unavailable';   // 本機 adapter 尚未接線（空實作回傳）

export interface SharedBaseResult<T = void> {
    code: SharedBaseResultCode;
    value?: T;
    reason?: string;
}

// ---------------------------------------------------------------------------
// 人員占用（武將同時只能做一件事）
// provisional：種類清單以包 17 拆卡為準，PM 裁決後可增補。
// ---------------------------------------------------------------------------

export type OccupancyKind = 'idle' | 'training' | 'dispatched' | 'academy' | 'tutoring' | 'lineage';

// ---------------------------------------------------------------------------
// 私塾班級狀態（P17-12a）
// provisional：狀態名與禁止轉移表由 P17-12a 實作時定稿。
// ---------------------------------------------------------------------------

export type PrivateTutoringStatus = 'unopened' | 'recruiting' | 'inSession' | 'graduated' | 'renewing';

// ---------------------------------------------------------------------------
// 事件（SharedBaseEvent 為唯一的跨系統事件格式；呼叫端只 emit，不直接互呼）
// ---------------------------------------------------------------------------

export type SharedBaseEvent =
    | { type: 'lifeSkill.practiced'; generalId: string; skillId: string; gained: number; season: number }
    | { type: 'lineage.inheritanceSettled'; childId: string; parentIds: readonly string[]; success: boolean }
    | { type: 'academy.graduated'; generalId: string; academyId: string }
    | { type: 'privateTutoring.enrolled'; generalId: string; route: 'fee' | 'referral' }
    | { type: 'occupancy.changed'; generalId: string; from: OccupancyKind | null; to: OccupancyKind | null }
    | { type: 'friendship.changed'; a: string; b: string; delta: number };

export type SharedBaseEventType = SharedBaseEvent['type'];

export type SharedBaseListener<T extends SharedBaseEventType = SharedBaseEventType> =
    (event: Extract<SharedBaseEvent, { type: T }>) => void;

// ---------------------------------------------------------------------------
// 獎勵出口（練習、傳承、學府結算共用）
// provisional：數值欄位（silver／items）的口徑以規格「金＝國家、銀兩＝家族」為準。
// ---------------------------------------------------------------------------

export interface RewardGrant {
    source: SharedBaseDomain;
    sourceId: string;
    items?: Readonly<Record<string, number>>;
    silver?: number;
}

// ---------------------------------------------------------------------------
// 既有模組的型別對齊（type-only re-export，執行期不載入）
// ---------------------------------------------------------------------------

export type {
    PracticeGameId,
    PracticeOutcome,
    PracticeResult,
} from '../life/LifeSkillPracticeEngine';
export type { ApplyPracticeOutcome } from '../life/LifeSkillPracticeSave';
export type { InheritanceRateConfig } from '../systems/LineageInheritanceRate';
export type { GeniusInvestment, GeniusRollResult, GeniusRules } from '../systems/LineageGeniusModel';
export type { DefaultArtConfig, MainAttr } from '../systems/LineageDefaultArt';
export type { CompatBonus, CompatSymbol } from '../systems/LineageCompatAndArtModel';
export type {
    SchoolEventChildOrigin,
    SchoolEventSeason,
    SchoolEventSettlement,
    SchoolRandomEvent,
} from '../systems/nurture/AcademySchoolEventEngine';
export type { AcademyId, AcademyStats } from '../systems/nurture/AcademyTypes';
