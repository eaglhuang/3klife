// @spec-source → 包17 實作拆卡「第 0 波／共用基底」；包18／19 補充（K-01～K-08）；介面契約見 docs/shared-base/INTERFACE-CONTRACT.md
/**
 * SharedBaseTypes — 共用基底的純型別層（不依賴 cc、不含玩法）。
 *
 * 只收斂多個系統共用的概念：
 *   - 領域識別（SharedBaseDomain）
 *   - 存檔保留鍵（SHARED_BASE_SAVE_KEYS）：各領域只能用自己的根鍵
 *   - 占用、道具、獎勵、經濟、市場、勢力態度、事件的型別與結果碼
 * 已存在的模組型別一律以 type-only re-export 對齊，不重造、不產生執行期依賴。
 *
 * 貨幣口徑（PM 裁示）：金＝國家／幕府府庫；銀兩＝家族。
 * 所有金額欄位皆為 provisional，數值待 PM 裁決後定稿。
 */

// ---------------------------------------------------------------------------
// 領域識別
// ---------------------------------------------------------------------------

export const SHARED_BASE_DOMAINS = ['lifeSkill', 'lineage', 'academy', 'privateTutoring'] as const;
export type SharedBaseDomain = typeof SHARED_BASE_DOMAINS[number];

// ---------------------------------------------------------------------------
// 存檔保留鍵
// 規則：新欄位只能掛在自己領域的根鍵下；舊鍵名不得改名（改名要走遷移）。
// existing＝已在 master；proposed＝預留；approved＝PM 已同意（K-01／K-02）。
// 新增鍵必須附「舊檔缺鍵時的預設值」，見 normalizeEconomySlice／normalizeMarketListings。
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
    /** approved（K-01）：府庫（金＝國家、糧）與武將個人錢包（personalGold） */
    economy: 'economy',
    /** approved（K-02）：掛單表 */
    marketListings: 'marketListings',
    /** approved（PM 2026-12-03）：傳承開蒙紀錄與師父次數（見 LineageSaveSlice、normalizeLineageSlice） */
    lineage: 'lineage',
} as const;

export type SharedBaseSaveKey = typeof SHARED_BASE_SAVE_KEYS[keyof typeof SHARED_BASE_SAVE_KEYS];

// ---------------------------------------------------------------------------
// 結果碼
// ---------------------------------------------------------------------------

export type SharedBaseResultCode =
    | 'ok'
    | 'refused'        // 規則拒絕（例：已被占用、餘額不足）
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
// 經濟（K-01、K-04）
// 金＝國家／幕府府庫（treasury 帳戶）；銀兩＝家族。
// 武將個人錢包（personal 帳戶）目前只承載 personalGold（provisional，口徑待 PM 確認）。
// 所有金額皆為 provisional。
// ---------------------------------------------------------------------------

/** 幣別：gold＝金（國家），grain＝糧（府庫糧草）。 */
export type EconomyCurrency = 'gold' | 'grain';

/** 帳戶：treasury＝國家府庫；personal＝武將個人錢包（只承載 gold）。 */
export type EconomyAccount =
    | { kind: 'treasury' }
    | { kind: 'personal'; generalId: string };

/** 存檔分區 economy 的形狀。舊檔缺鍵時以 ECONOMY_SAVE_DEFAULT 補齊（見 normalizeEconomySlice）。 */
export interface EconomySaveSlice {
    /** 國家府庫。 */
    treasury: {
        /** 金＝國家府庫（provisional） */
        gold: number;
        /** 糧（provisional） */
        grain: number;
    };
    /** 武將個人錢包，以武將 id 為鍵；金額 provisional。 */
    personalGold: Readonly<Record<string, number>>;
    /** 市場掛單表（生活圈武將買賣寫入；舊檔缺鍵即空陣列）。 */
    marketListings?: MarketListing[];
    /** 市場成交紀錄（近期賣出數供物價波動使用；舊檔缺鍵即空陣列）。 */
    marketRecords?: MarketTradeRecord[];
    /**
     * 靈玉（付費貨幣），12/22 使用者裁定：獨立欄位 economy.spiritJade，不併入 treasury。
     * 舊檔缺鍵讀成 0（normalizeEconomySlice）；不升 SAVE_VERSION。
     */
    spiritJade?: number;
}

/** 一筆市場成交紀錄（由 MarketTradeTick 寫入）。 */
export interface MarketTradeRecord {
    season: number;
    timestamp: number;
    listingId: string;
    sellerId: string;
    buyerId: string;
    itemId: string;
    count: number;
    /** 成交總價（金） */
    price: number;
}

export const ECONOMY_SAVE_DEFAULT: EconomySaveSlice = {
    treasury: { gold: 0, grain: 0 },
    personalGold: {},
};

// ---------------------------------------------------------------------------
// 市場掛單（K-02、K-04）
// 金＝國家。掛單單價以金計（provisional）。
// ---------------------------------------------------------------------------

export interface MarketListing {
    id: string;
    sellerId: string;
    itemId: string;
    count: number;
    /** 單價，以金計（金＝國家），provisional */
    unitPriceGold: number;
    buyerId: string | null;
    createdSeason: number;
    /** 成交時的季數；未成交為 null */
    settledAt: number | null;
}

// ---------------------------------------------------------------------------
// 勢力態度（K-06）
// M2 只用四軸；野心軸延至 M4 再加。新增軸只需在此陣列追加，不改既有欄位結構。
// ---------------------------------------------------------------------------

export const FACTION_ATTITUDE_AXES = ['affinity', 'hostility', 'gratitude', 'suspicion'] as const;
export type FactionAttitudeAxis = typeof FACTION_ATTITUDE_AXES[number];

export type FactionAttitude = Readonly<Record<FactionAttitudeAxis, number>>;

// ---------------------------------------------------------------------------
// 事件（SharedBaseEvent 為唯一的跨系統事件格式；呼叫端只 emit，不直接互呼）
// ---------------------------------------------------------------------------

export type SharedBaseEvent =
    | { type: 'lifeSkill.practiced'; generalId: string; skillId: string; gained: number; season: number }
    | { type: 'lineage.inheritanceSettled'; childId: string; parentIds: readonly string[]; success: boolean }
    | { type: 'academy.graduated'; generalId: string; academyId: string }
    | { type: 'privateTutoring.enrolled'; generalId: string; route: 'fee' | 'referral' }
    | { type: 'occupancy.changed'; generalId: string; from: OccupancyKind | null; to: OccupancyKind | null }
    | { type: 'friendship.changed'; a: string; b: string; delta: number }
    | { type: 'economy.walletChanged'; account: EconomyAccount; currency: EconomyCurrency; delta: number; reason: string }
    | { type: 'market.listingSettled'; listingId: string; sellerId: string; buyerId: string }
    | { type: 'season.payrollSettled'; season: number; year: number }
    | { type: 'faction.attitudeChanged'; factionId: string; axis: FactionAttitudeAxis; delta: number }
    | { type: 'faction.seasonSettled'; season: number; year: number };

export type SharedBaseEventType = SharedBaseEvent['type'];

export type SharedBaseListener<T extends SharedBaseEventType = SharedBaseEventType> =
    (event: Extract<SharedBaseEvent, { type: T }>) => void;

// ---------------------------------------------------------------------------
// 獎勵出口（練習、傳承、學府結算共用）
// provisional：silver＝銀兩（家族）；金＝國家。
// ---------------------------------------------------------------------------

export interface RewardGrant {
    source: SharedBaseDomain;
    sourceId: string;
    items?: Readonly<Record<string, number>>;
    /** 銀兩（家族），provisional */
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

// ---------------------------------------------------------------------------
// 舊檔相容：缺鍵補預設值（X03 遷移測試使用）
// ---------------------------------------------------------------------------

/** 靈玉讀取：非有限數、負數一律回退 0；小數無條件捨去。 */
export function normalizeSpiritJade(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

/** 讀取 economy 分區；缺欄位或型別錯誤時逐欄回退到預設值，不拋錯。 */
export function normalizeEconomySlice(raw: unknown): EconomySaveSlice {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<EconomySaveSlice>;
    const treasury = (src.treasury && typeof src.treasury === 'object' ? src.treasury : {}) as Partial<EconomySaveSlice['treasury']>;
    const personal = src.personalGold && typeof src.personalGold === 'object' ? src.personalGold : {};
    const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    return {
        treasury: {
            gold: num(treasury.gold, ECONOMY_SAVE_DEFAULT.treasury.gold),
            grain: num(treasury.grain, ECONOMY_SAVE_DEFAULT.treasury.grain),
        },
        personalGold: { ...personal },
        spiritJade: normalizeSpiritJade(src.spiritJade),
        ...(Array.isArray(src.marketListings) ? { marketListings: src.marketListings.map((e) => ({ ...e })) } : {}),
        ...(Array.isArray(src.marketRecords) ? { marketRecords: src.marketRecords.map((e) => ({ ...e })) } : {}),
    };
}

/** 傳承分區 lineage（approved 2026-12-03）：開蒙紀錄與傳承師次數。 */
export interface LineageKaimengRecord {
    childId: string;
    year: number;
    mentorAId: string;
    mentorBId: string;
    chosenMentorId: string;
    chosenSide: 'A' | 'B';
    policy: 'steady' | 'risk' | 'odd';
    /** 正式拜入的師門 id；再育體為 null */
    chosenShimenId: string | null;
}

/** 家學奧義紀錄（規格 §4A）：親生子出生時一次判定，存讀檔不重抽；開蒙禮完成時 activated 轉 true。 */
export interface FamilyArtRecord {
    childId: string;
    /** 家學奧義 id（1 階） */
    artId: string;
    tier: 1;
    /** 持有此奧義的父母 id */
    fromParentIds: string[];
    grantedYear: number;
    activated: boolean;
}

export interface LineageSaveSlice {
    /** childId → 開蒙紀錄（有值即一生一次已做完） */
    kaimeng: Record<string, LineageKaimengRecord>;
    /** childId → 家學奧義紀錄（僅親生子；孤兒與再育體不寫入） */
    familyArt: Record<string, FamilyArtRecord>;
    /** 年份（字串）→ 當年開蒙次數 */
    kaimengByYear: Record<string, number>;
    /** mentorId → 累計被傳承次數（不含豁免：家主、生父母預設傳承） */
    teachLifetime: Record<string, number>;
    /** `${mentorId}|${year}` → 當年計入上限的傳承次數 */
    teachByYear: Record<string, number>;
}

export const LINEAGE_SAVE_DEFAULT: LineageSaveSlice = Object.freeze({
    kaimeng: {},
    familyArt: {},
    kaimengByYear: {},
    teachLifetime: {},
    teachByYear: {},
}) as LineageSaveSlice;

/** 家學奧義分區：缺鍵或單筆格式錯誤的項目直接丟棄（舊存檔無此鍵時為空表）。 */
function normalizeFamilyArtMap(raw: unknown): Record<string, FamilyArtRecord> {
    const out: Record<string, FamilyArtRecord> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, rec] of Object.entries(raw as Record<string, unknown>)) {
        if (!rec || typeof rec !== 'object') continue;
        const r = rec as Partial<FamilyArtRecord>;
        const parents = Array.isArray(r.fromParentIds) ? r.fromParentIds.filter((p): p is string => typeof p === 'string') : null;
        if (typeof r.childId !== 'string' || typeof r.artId !== 'string' || r.artId.length === 0) continue;
        if (r.tier !== 1 || parents === null || typeof r.grantedYear !== 'number' || typeof r.activated !== 'boolean') continue;
        out[k] = { childId: r.childId, artId: r.artId, tier: 1, fromParentIds: parents, grantedYear: r.grantedYear, activated: r.activated };
    }
    return out;
}

/** 讀取 lineage 分區；缺鍵、非物件或單一項目型別錯誤時回退為預設（不拋錯，舊存檔不壞）。 */
export function normalizeLineageSlice(raw: unknown): LineageSaveSlice {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof LineageSaveSlice, unknown>>;
    const numMap = (v: unknown): Record<string, number> => {
        const out: Record<string, number> = {};
        if (v && typeof v === 'object') {
            for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
                if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = n;
            }
        }
        return out;
    };
    const kaimeng: Record<string, LineageKaimengRecord> = {};
    if (src.kaimeng && typeof src.kaimeng === 'object') {
        for (const [k, rec] of Object.entries(src.kaimeng as Record<string, unknown>)) {
            if (rec && typeof rec === 'object' && typeof (rec as LineageKaimengRecord).childId === 'string') {
                kaimeng[k] = { ...(rec as LineageKaimengRecord) };
            }
        }
    }
    return {
        kaimeng,
        familyArt: normalizeFamilyArtMap(src.familyArt),
        kaimengByYear: numMap(src.kaimengByYear),
        teachLifetime: numMap(src.teachLifetime),
        teachByYear: numMap(src.teachByYear),
    };
}

/** 讀取 marketListings 分區；缺鍵或非陣列時回傳空表。 */
export function normalizeMarketListings(raw: unknown): MarketListing[] {
    return Array.isArray(raw) ? raw.map((entry) => ({ ...(entry as MarketListing) })) : [];
}
