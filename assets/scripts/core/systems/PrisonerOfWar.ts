// @spec-source → 俘虜處理系統.md (doc_spec_0021) §A 傭兵豁免、§F 勸降率 / 招募消耗 / 放走回報 / 監獄產出、§I POW_Record、覆寫裁定（招募扣城市兵源）；Q74 試用傭兵絕對豁免
/**
 * PrisonerOfWar — 俘虜產生與四選一處置（純邏輯，不依賴 cc）
 *
 * 流程：
 *   1. 戰勝後 createPowRecord()：敗將變成 POW_Record（試用傭兵絕對豁免，回傳 null）。
 *      Record 內預先算好四個選項的成功率 / 消耗 / 產出 / 名聲，給四選一彈窗直接顯示。
 *   2. resolvePowDecision()：勸降擲骰、招募檢查黃金與城市兵源、無期徒刑檢查監獄格數、放走得名聲。
 *   3. 每季 prisonYieldOneSeason()：關押中的俘虜產出情報與資源。
 *
 * 全部是純函式；黃金錢包、名冊、城市兵源由 GameSession / UI 依結果寫回。
 *
 * Unity 對照：像戰後的 LootTable + DialogChoice：Record 是 ScriptableObject 快照，
 * Resolve() 只回傳結果結構，由 Presenter 決定怎麼改存檔與播動畫。
 */

export type PowDecision = 'persuade' | 'recruit' | 'imprison' | 'release' | 'behead';
export type PowRarity = 'R' | 'SR' | 'SSR';

/** 產生俘虜需要的最小武將資料 */
export interface PowTarget {
    id: string;
    name: string;
    cha?: number;
    luk?: number;
    int?: number;
    pol?: number;
    loyalty?: number | null;
    rarityTier?: string;
    hiddenFlags?: readonly string[];
    isMercenary?: boolean;
    templateFlag?: string;
    /** 性別：資料為「女」「男」（FEM-05 用來判斷是否為女俘虜） */
    gender?: string;
}

export interface PowPersuader {
    cha?: number;
    luk?: number;
}

export interface PowOptions {
    /** 勸降成功率（0~100，%） */
    persuadeRate: number;
    recruitCost: { gold: number; troops: number };
    prisonYield: { intel: number; resource: number };
    releaseFame: number;
}

export interface PowRecord {
    targetUid: string;
    targetName: string;
    rarity: PowRarity;
    options: PowOptions;
    decision: PowDecision | null;
}

// ── 常數 ───────────────────────────────────────────────────────────────────

export const PERSUADE_BASE_RATE = 20;
/** 勸降率上下限（暫定：規格沒寫，避免必成或必敗） */
export const PERSUADE_RATE_MIN = 1;
export const PERSUADE_RATE_MAX = 95;
/** 俘虜沒有忠誠度資料時的預設（暫定） */
export const DEFAULT_TARGET_LOYALTY = 60;

export const RECRUIT_COST: Readonly<Record<PowRarity, { gold: number; troops: number }>> = {
    R: { gold: 500, troops: 200 },
    SR: { gold: 2000, troops: 500 },
    SSR: { gold: 8000, troops: 1500 },
};

/** 放走名聲 = Rarity × 100；以 POW_Record 範例（SSR → 500）推回 R=1、SR=3、SSR=5（暫定） */
export const RELEASE_FAME: Readonly<Record<PowRarity, number>> = { R: 100, SR: 300, SSR: 500 };
/** 放走後未來主動來投的機率（規格 5%） */
export const FUTURE_RETURN_CHANCE = 0.05;

/** 監獄初始格數（規格 3，付費可擴到 10） */
export const PRISON_SLOTS_INITIAL = 3;
export const PRISON_SLOTS_MAX = 10;

/**
 * 監獄容量表（ECO-14，依主城等級；PM 暫定，企劃可改此表）：
 * 等級 1–2 為 3、每兩級 +1、等級 15 起封頂 10，即 min(10, 3 + floor((Lv − 1) / 2))。
 */
export const PRISON_CAPACITY_BY_LEVEL: readonly { fromLevel: number; capacity: number }[] = [
    { fromLevel: 1, capacity: 3 },
    { fromLevel: 3, capacity: 4 },
    { fromLevel: 5, capacity: 5 },
    { fromLevel: 7, capacity: 6 },
    { fromLevel: 9, capacity: 7 },
    { fromLevel: 11, capacity: 8 },
    { fromLevel: 13, capacity: 9 },
    { fromLevel: 15, capacity: PRISON_SLOTS_MAX },
];

/** 主城等級對應的監獄容量；等級低於表內第一列時取第一列 */
export function prisonCapacityOf(territoryLevel: number): number {
    let capacity = PRISON_CAPACITY_BY_LEVEL[0].capacity;
    for (const row of PRISON_CAPACITY_BY_LEVEL) {
        if (territoryLevel >= row.fromLevel) capacity = row.capacity;
    }
    return capacity;
}

/** 試用傭兵旗標（傭兵系統 Template.Flag） */
export const MERC_TRIAL_FLAG = 'MERC_TRIAL';

// ── 產生 ───────────────────────────────────────────────────────────────────

/** 遊戲 rarityTier → 俘虜稀有度：legendary=SSR、epic=SR、其餘 R（暫定） */
export function powRarityOf(rarityTier: string | undefined): PowRarity {
    const tier = (rarityTier ?? '').toLowerCase();
    if (tier === 'legendary' || tier === 'ssr' || tier === 'ur') return 'SSR';
    if (tier === 'epic' || tier === 'sr') return 'SR';
    return 'R';
}

/** 女俘虜來源標籤（可結緣女性來源系統 §I FemaleSource）；男俘虜或豁免者為 null */
export interface CaptiveFemaleSource {
    Source_Type: 'CAPTIVE';
    /** 俘虜品質上限為 SR（來源表：戰場俘虜 SR~N）；R 原樣保留 */
    Quality_Grade: 'SR' | 'R';
    Acquired_Season: number;
}

const FEMALE_GENDER_VALUES: readonly string[] = ['女', 'female'];

/** 破城後抓到的女俘虜會帶上 CAPTIVE 來源（FEM-05）。品質對應暫定：SSR→SR、SR→SR、R→R */
export function captiveFemaleSourceOf(target: PowTarget, season: number): CaptiveFemaleSource | null {
    if (isPowExempt(target)) return null;
    if (!FEMALE_GENDER_VALUES.includes(target.gender ?? '')) return null;
    return {
        Source_Type: 'CAPTIVE',
        Quality_Grade: powRarityOf(target.rarityTier) === 'R' ? 'R' : 'SR',
        Acquired_Season: season,
    };
}

/** 試用傭兵（MERC-06 / Q74）：出戰不寫入永久紀錄（精力、戰績、功勳），戰敗必定安全撤退、不可被俘 */
export function isTrialMercenary(target: PowTarget): boolean {
    return Boolean(target.isMercenary)
        || target.templateFlag === MERC_TRIAL_FLAG
        || (target.hiddenFlags ?? []).includes(MERC_TRIAL_FLAG);
}

/** 試用傭兵（Q74）：戰敗必定安全撤退，不可被俘 */
export function isPowExempt(target: PowTarget): boolean {
    return isTrialMercenary(target);
}

function num(value: number | null | undefined, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Persuade_Rate = 20% + (說客 CHR − 俘虜 CHR) × 0.5 + 說客 LUK × 0.2% − 俘虜忠誠 × 0.3% + 道具加成 + 探望加成；夾在 1%~95%。
 * 探望加成（12/09 裁決，只有已關押者有探望）由呼叫端用 visitRateBonusOf 算好傳入；俘虜剛被俘時傳 0。
 * 回傳百分比（保留一位小數）。
 */
export function persuadeRate(persuader: PowPersuader, target: PowTarget, itemBonus = 0, visitBonus = 0): number {
    const chrBonus = (num(persuader.cha) - num(target.cha)) * 0.5;
    const lukBonus = num(persuader.luk) * 0.2;
    const loyaltyPenalty = num(target.loyalty, DEFAULT_TARGET_LOYALTY) * 0.3;
    const raw = PERSUADE_BASE_RATE + chrBonus + lukBonus - loyaltyPenalty + num(itemBonus) + num(visitBonus);
    return Math.round(Math.max(PERSUADE_RATE_MIN, Math.min(PERSUADE_RATE_MAX, raw)) * 10) / 10;
}

/** 監獄每季：情報 = INT × 0.1、資源 = 50 + POL × 0.5（取整） */
export function prisonYieldOf(target: PowTarget): { intel: number; resource: number } {
    return { intel: Math.floor(num(target.int) * 0.1), resource: Math.floor(50 + num(target.pol) * 0.5) };
}

/** 戰勝後敗將 → POW_Record；試用傭兵回傳 null */
export function createPowRecord(target: PowTarget, persuader: PowPersuader, itemBonus = 0): PowRecord | null {
    if (isPowExempt(target)) return null;
    const rarity = powRarityOf(target.rarityTier);
    return {
        targetUid: target.id,
        targetName: target.name,
        rarity,
        options: {
            persuadeRate: persuadeRate(persuader, target, itemBonus),
            recruitCost: { ...RECRUIT_COST[rarity] },
            prisonYield: prisonYieldOf(target),
            releaseFame: RELEASE_FAME[rarity],
        },
        decision: null,
    };
}

// ── 處置 ───────────────────────────────────────────────────────────────────

export type PowFailReason = 'PERSUADE_GRUDGE' | 'BEHEAD_FORBIDDEN' | 'PERSUADE_FAILED' | 'GOLD_SHORT' | 'CITY_TROOPS_SHORT' | 'PRISON_FULL' | 'ALREADY_DECIDED';

export interface PowResolveContext {
    /** 0~1 的亂數（勸降擲骰用；可注入） */
    random: () => number;
    gold: number;
    cityTroops: number;
    prisonUsed: number;
    prisonSlots?: number;
    /** ?powFour=1：俘虜和玩家有仇，勸降必失敗 */
    hostile?: boolean;
    /** ?powFour=1：不能斬（君主、未成年、年齡不明）；沒給＝不能斬 */
    canBehead?: boolean;
}

export interface PowResolution {
    decision: PowDecision;
    ok: boolean;
    reasons: PowFailReason[];
    /** 俘虜加入麾下（勸降成功或招募） */
    joined: boolean;
    imprisoned: boolean;
    released: boolean;
    /** ?powFour=1：已斬首 */
    executed?: boolean;
    goldSpent: number;
    cityTroopsSpent: number;
    fameGained: number;
    /** 勸降擲出的值（0~100），方便 UI 與測試 */
    roll?: number;
    record: PowRecord;
}

function resolved(record: PowRecord, decision: PowDecision, patch: Partial<PowResolution>): PowResolution {
    const ok = (patch.reasons ?? []).length === 0;
    return {
        decision,
        ok,
        reasons: [],
        joined: false,
        imprisoned: false,
        released: false,
        goldSpent: 0,
        cityTroopsSpent: 0,
        fameGained: 0,
        ...patch,
        // 勸降失敗也算做過決定（俘虜寧死不屈，後續可改關押或放走）；資源不足或已處置則 record 不變
        record: ok || patch.roll !== undefined ? { ...record, decision } : record,
    };
}

/**
 * 四選一處置。資源不足（黃金 / 城市兵源 / 監獄）時不扣任何東西、record 保持未決定，UI 可讓玩家改選；
 * 勸降失敗會記下決定（不能重擲），俘虜仍在手上，可再選關押或放走。
 */
export function resolvePowDecision(record: PowRecord, decision: PowDecision, ctx: PowResolveContext): PowResolution {
    if (record.decision !== null && record.decision !== 'persuade') {
        return resolved(record, decision, { reasons: ['ALREADY_DECIDED'] });
    }
    if (record.decision === 'persuade' && decision === 'persuade') {
        return resolved(record, decision, { reasons: ['ALREADY_DECIDED'] });
    }
    switch (decision) {
        case 'persuade': {
            if (ctx.hostile) return resolved(record, decision, { reasons: ['PERSUADE_GRUDGE'], roll: 100 });
            const roll = Math.round(ctx.random() * 1000) / 10;
            const success = roll < record.options.persuadeRate;
            return resolved(record, decision, success ? { joined: true, roll } : { reasons: ['PERSUADE_FAILED'], roll });
        }
        case 'recruit': {
            const { gold, troops } = record.options.recruitCost;
            const reasons: PowFailReason[] = [];
            if (ctx.gold < gold) reasons.push('GOLD_SHORT');
            if (ctx.cityTroops < troops) reasons.push('CITY_TROOPS_SHORT');
            if (reasons.length > 0) return resolved(record, decision, { reasons });
            return resolved(record, decision, { joined: true, goldSpent: gold, cityTroopsSpent: troops });
        }
        case 'imprison': {
            const slots = ctx.prisonSlots ?? PRISON_SLOTS_INITIAL;
            if (ctx.prisonUsed >= slots) return resolved(record, decision, { reasons: ['PRISON_FULL'] });
            return resolved(record, decision, { imprisoned: true });
        }
        case 'behead':
            if (ctx.canBehead !== true) return resolved(record, decision, { reasons: ['BEHEAD_FORBIDDEN'] });
            return resolved(record, decision, { executed: true });
        case 'release':
        default:
            return resolved(record, 'release', { released: true, fameGained: record.options.releaseFame });
    }
}

// ── 監獄 ───────────────────────────────────────────────────────────────────

export interface PrisonEntry<T = unknown> {
    targetUid: string;
    targetName: string;
    imprisonedSeason: number;
    yieldPerSeason: { intel: number; resource: number };
    /** 被俘當下的累計季數（選填；舊存檔沒有就不顯示） */
    capturedSeason?: number;
    /** 被俘當下的所屬勢力 id（選填；取不到敵將勢力時不寫） */
    factionId?: string;
    /** 被俘武將快照（12/09 裁決：已關押者可招降，招降成功要靠它入名冊；舊存檔沒有就不能招降） */
    target?: T;
    /** 探望次數（12/09 裁決：招降機率看探望次數；每次探望加一，招降一次後歸零） */
    visits?: number;
}

/** 暫定：無期徒刑每位囚犯每季交出傳家寶物的機率（企劃未定，PM 暫定） */
export const PRISON_TREASURE_DROP_RATE = 0.05;

/** 無期徒刑每季傳家寶物掉落數：每位關押中的俘虜各擲一次（EQP-09） */
export function rollPrisonTreasures(prisoners: readonly PrisonEntry[], random: () => number): number {
    return rollPrisonTreasureDonors(prisoners, random).length;
}

/** 同上，但回傳本季交出傳家寶物的俘虜，供顯示劇本句（道具系統 §G，PROG-2-1774） */
export function rollPrisonTreasureDonors(prisoners: readonly PrisonEntry[], random: () => number): PrisonEntry[] {
    return prisoners.filter(() => random() < PRISON_TREASURE_DROP_RATE);
}

/** 囚犯 {Name} 交出了一件傳家寶：{ItemName} */
export function prisonTreasureLine(name: string, itemName: string): string {
    return `囚犯 ${name} 交出了一件傳家寶：${itemName}`;
}

/** 關押中的俘虜每季產出合計 */
export function prisonYieldOneSeason(prisoners: readonly PrisonEntry[]): { intel: number; resource: number } {
    return prisoners.reduce(
        (sum, p) => ({ intel: sum.intel + p.yieldPerSeason.intel, resource: sum.resource + p.yieldPerSeason.resource }),
        { intel: 0, resource: 0 },
    );
}

// ── 字串（俘虜處理 §G / §H） ────────────────────────────────────────────────

export function powOptionLabels(record: PowRecord): Record<PowDecision, string> {
    return {
        persuade: `勸降（成功率 ${record.options.persuadeRate}%）`,
        recruit: `招募（消耗 ${record.options.recruitCost.gold} 黃金 + ${record.options.recruitCost.troops} 城市兵源）`,
        imprison: '無期徒刑（每季獲得情報）',
        release: `放走（獲得 ${record.options.releaseFame} 名聲）`,
        behead: '斬首',
    };
}

export const POW_FAIL_TEXT: Readonly<Record<PowFailReason, string>> = {
    PERSUADE_FAILED: '勸降失敗…寧死不屈。',
    GOLD_SHORT: '黃金不足',
    CITY_TROOPS_SHORT: '城市兵源不足',
    PRISON_FULL: '監獄已滿',
    ALREADY_DECIDED: '此俘虜已處置',
    PERSUADE_GRUDGE: '他恨你入骨，絕不投降。',
    BEHEAD_FORBIDDEN: '這位不能斬',
};

export function powResultLine(resolution: PowResolution): string {
    const name = resolution.record.targetName;
    if (!resolution.ok) return resolution.reasons.map((r) => (r === 'PERSUADE_FAILED' ? `${name}：寧死不降！` : POW_FAIL_TEXT[r])).join('、');
    switch (resolution.decision) {
        case 'persuade': return `${name}：主公仁義，${name} 願效死命！`;
        case 'recruit': return `以金帛厚禮招攬 ${name}，${name} 勉強就範。`;
        case 'imprison': return `${name} 被投入大牢，每日審訊取得情報。`;
        case 'behead': return `${name} 已斬首。`;
        case 'release':
        default: return `主公義釋 ${name}，${name}：此恩必報！`;
    }
}

// ── 存檔狀態 ───────────────────────────────────────────────────────────────

/** 待處置的俘虜：record + 被俘當下的武將資料（加入麾下時寫進名冊） */
export interface PendingPrisoner<T = unknown> {
    record: PowRecord;
    target: T;
    /** 俘虜身上的虎符 uid（POW-08 暫定）；沒有記錄就不轉移，勸降／招募成功轉給他，放走則帶走 */
    tallyId?: string;
    /** 敵將天生虎符的模板 id（兵種（虎符）系統規則 8）：招降成功時放進玩家虎符庫；玩家已持有同張則不放 */
    nativeTacticId?: string;
    /** 被俘當下的累計季數（選填；舊存檔沒有就不顯示） */
    capturedSeason?: number;
    /** 被俘當下的所屬勢力 id（選填；取不到敵將勢力時不寫） */
    factionId?: string;
}

/** 被放走的俘虜：之後每季有機率主動來投（規格 §F Future_Return_Chance） */
export interface PrisonReleaseEntry {
    targetUid: string;
    targetName: string;
    releasedSeason: number;
}

/** 作廢紀錄的哨兵季：永遠不小於任何季，rollFutureReturns 不會命中；JSON 安全整數，存讀後保留 */
export const SUPERSEDED_RELEASE_SEASON = Number.MAX_SAFE_INTEGER;

export interface PrisonState<T = unknown> {
    pending: PendingPrisoner<T>[];
    prisoners: PrisonEntry<T>[];
    slots: number;
    /** 玩家名聲（放走俘虜累積） */
    fame: number;
    /** 累積情報（監獄產出） */
    intel: number;
    /** 已放走、尚未來投的俘虜 */
    released: PrisonReleaseEntry[];
    /** 曾經抓到過俘虜（選填；舊存檔沒有，讀檔時依清單推算）。大廳選單的監獄項目靠它決定要不要出現 */
    everCaptured?: boolean;
}

export function createPrisonState<T = unknown>(): PrisonState<T> {
    return { pending: [], prisoners: [], slots: PRISON_SLOTS_INITIAL, fame: 0, intel: 0, released: [] };
}

function nonNegInt(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

/** 被俘資料選填欄位：只取型別正確的值，缺或壞就不帶（舊存檔相容） */
export function captureMetaFields(entry: { capturedSeason?: unknown; factionId?: unknown }): { capturedSeason?: number; factionId?: string } {
    const capturedSeason = typeof entry.capturedSeason === 'number' && Number.isFinite(entry.capturedSeason) && entry.capturedSeason >= 0
        ? Math.floor(entry.capturedSeason)
        : undefined;
    const factionId = typeof entry.factionId === 'string' && entry.factionId.length > 0 ? entry.factionId : undefined;
    return {
        ...(capturedSeason !== undefined ? { capturedSeason } : {}),
        ...(factionId !== undefined ? { factionId } : {}),
    };
}

/** 回傳副本：壞掉的選填欄位會被移除，正確的欄位保留 */
export function withCaptureMeta<X extends { capturedSeason?: unknown; factionId?: unknown }>(entry: X): X {
    const copy: Record<string, unknown> = { ...entry };
    delete copy.capturedSeason;
    delete copy.factionId;
    return { ...copy, ...captureMetaFields(entry) } as X;
}

/** 舊存檔沒有欄位時回傳空監獄；壞掉的項目略過 */
export function normalizePrisonState<T = unknown>(raw: unknown): PrisonState<T> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return createPrisonState<T>();
    const r = raw as Partial<PrisonState<T>>;
    const pending = Array.isArray(r.pending)
        ? r.pending
            .filter((p): p is PendingPrisoner<T> => Boolean(p && p.record && typeof p.record.targetUid === 'string'))
            .map((p) => withCaptureMeta(p))
        : [];
    const prisoners = Array.isArray(r.prisoners)
        ? r.prisoners
            .filter((p): p is PrisonEntry<T> => Boolean(p && typeof p.targetUid === 'string' && p.yieldPerSeason))
            .map((p) => withCaptureMeta(p))
            .map((p) => (p.visits === undefined ? p : { ...p, visits: nonNegInt(p.visits, 0) }))
        : [];
    const released = Array.isArray(r.released)
        ? r.released.filter((p): p is PrisonReleaseEntry => Boolean(p && typeof p.targetUid === 'string'))
        : [];
    return {
        pending,
        prisoners,
        slots: Math.min(PRISON_SLOTS_MAX, Math.max(PRISON_SLOTS_INITIAL, nonNegInt(r.slots, PRISON_SLOTS_INITIAL))),
        fame: nonNegInt(r.fame, 0),
        intel: nonNegInt(r.intel, 0),
        released,
        ...(r.everCaptured === true || pending.length > 0 || prisoners.length > 0 || released.length > 0 ? { everCaptured: true } : {}),
    };
}

/** 放走俘虜：加入未來來投名單（回傳新狀態，不改原物件） */
export function addReleasedPrisoner<T = unknown>(state: PrisonState<T>, entry: PrisonReleaseEntry): PrisonState<T> {
    return { ...state, released: [...state.released, entry] };
}

/** 此人再次進入玩家手中（再俘或入冊）時，把他既有的放走紀錄作廢：releasedSeason 改為哨兵（不加欄位，不刪紀錄，供裝備／名聲一次性判定） */
export function supersedeReleasedPrisoner<T = unknown>(state: PrisonState<T>, targetUid: string): PrisonState<T> {
    if (!state.released.some((p) => p.targetUid === targetUid && p.releasedSeason !== SUPERSEDED_RELEASE_SEASON)) return state;
    return { ...state, released: state.released.map((p) => (p.targetUid === targetUid ? { ...p, releasedSeason: SUPERSEDED_RELEASE_SEASON } : p)) };
}

/**
 * 每季擲一次未來來投：只看放走於「更早的季」的俘虜，每人 FUTURE_RETURN_CHANCE 機率來投。
 * 來投者從 released 名單移除並回傳，由呼叫端決定如何加回名冊。亂數可注入。
 * 暫定：每季各擲一次（規格只寫「未來某季」與 5%）。
 */
export function rollFutureReturns<T = unknown>(
    state: PrisonState<T>,
    season: number,
    random: () => number,
): { state: PrisonState<T>; returned: PrisonReleaseEntry[] } {
    const returned: PrisonReleaseEntry[] = [];
    const remaining: PrisonReleaseEntry[] = [];
    for (const entry of state.released) {
        const eligible = entry.releasedSeason < season;
        if (eligible && random() < FUTURE_RETURN_CHANCE) returned.push(entry);
        else remaining.push(entry);
    }
    return { state: { ...state, released: remaining }, returned };
}
