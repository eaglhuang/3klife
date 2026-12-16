/**
 * AcademyChallengeAffix — 挑戰詞綴（純函式，不依賴 cc，未接畫面，feature flag 預設關閉）。
 *
 * 玩家開局自選最多 N 個限制，結業達標評級後換收集獎勵（稱號、圖鑑頁），不送數值強度。
 * 資料：academy-challenge-affixes.json（與輪替詞綴的 academy-affixes.json 分開，本模組只讀後者的效果定義與點數權重）。
 * 旗標關閉：所有查詢回傳空結果，呼叫端不用另外判斷。
 */
import challengeJson from '../../../../resources/data/academy-challenge-affixes.json';
import seasonRulesJson from '../../../../resources/data/academy-season-challenge-rules.json';
import statGroupsJson from '../../../../resources/data/academy-challenge-stat-groups.json';
import { ACADEMY_AFFIX_CONFIG, combineAffixEffects, type AffixEffect, type AffixEffectType, type AffixTotals } from './AcademyAffix';
import { seasonIndexOf } from './AcademyGrowthRules';
import { ACADEMY_STAT_KEYS, academyYearOf, type AcademyStatKey } from './AcademyTypes';

export interface ChallengeReward {
    readonly titleKey: string;
    readonly collectionPageId: string;
}

export interface ChallengeAffix {
    readonly id: string;
    readonly nameKey: string;
    readonly descKey: string;
    readonly effects: readonly AffixEffect[];
    readonly conflicts: readonly string[];
    /** 淨點數（十分之一點），必須 <= 0 */
    readonly netTenths: number;
    readonly reward: ChallengeReward;
}

export interface ChallengeAffixConfig {
    readonly enabled: boolean;
    readonly maxSelectCount: number;
    readonly minClearGrade: string;
    readonly fullSet: ChallengeReward;
    readonly affixes: readonly ChallengeAffix[];
}

export interface ChallengeSelectionCheck {
    readonly ok: boolean;
    readonly reason: 'ok' | 'disabled' | 'unknown' | 'duplicate' | 'tooMany' | 'conflict';
    readonly detail?: string;
}

export interface ChallengeClearResult {
    readonly cleared: boolean;
    /** 本次新解鎖的稱號 key（已擁有的不重複給） */
    readonly newTitleKeys: readonly string[];
    readonly newCollectionPageIds: readonly string[];
}

const GRADE_RANK: Readonly<Record<string, number>> = { C: 0, B: 1, A: 2, S: 3 };
const EFFECT_TYPES: readonly AffixEffectType[] = [
    'courseGainPct', 'fatigueGainPct', 'injuryRatePct', 'factorStarBonus',
    'supportDisabled', 'summerBiasPct', 'restRecoveryPct', 'gambleSuccessPct',
];

function fail(msg: string): never {
    throw new Error(`academy challenge affix: ${msg}`);
}

function str(v: unknown, what: string): string {
    if (typeof v !== 'string' || v.length === 0) fail(`${what} must be a non-empty string`);
    return v;
}

/** 解析並驗證；淨點數 > 0、衝突不對稱、獎勵重複一律丟錯。 */
export function parseChallengeAffixConfig(raw: unknown): ChallengeAffixConfig {
    const r = raw as Record<string, unknown>;
    if (typeof r !== 'object' || r === null) fail('config missing');
    if (typeof r.enabled !== 'boolean') fail('enabled must be boolean');
    const max = r.maxSelectCount;
    if (typeof max !== 'number' || !Number.isInteger(max) || max < 1) fail('maxSelectCount must be a positive integer');
    const minClearGrade = str(r.minClearGrade, 'minClearGrade');
    if (!(minClearGrade in GRADE_RANK)) fail(`minClearGrade "${minClearGrade}" invalid`);
    if (!Array.isArray(r.affixes) || r.affixes.length < 4 || r.affixes.length > 6) fail('affixes must have 4 to 6 entries');
    const weights = ACADEMY_AFFIX_CONFIG.pointWeightTenths;
    const seen = new Set<string>();
    const titles = new Set<string>();
    const pages = new Set<string>();
    const affixes: ChallengeAffix[] = (r.affixes as Array<Record<string, unknown>>).map((a) => {
        const id = str(a.id, 'affix.id');
        if (seen.has(id)) fail(`duplicate id "${id}"`);
        seen.add(id);
        if (ACADEMY_AFFIX_CONFIG.affixes.some((x) => x.id === id)) fail(`${id} collides with academy-affixes.json`);
        if (!Array.isArray(a.effects) || a.effects.length === 0) fail(`${id}.effects must be non-empty`);
        let net = 0;
        const effects = (a.effects as Array<Record<string, unknown>>).map((e) => {
            if (!EFFECT_TYPES.includes(e.type as AffixEffectType)) fail(`${id} unknown effect "${String(e.type)}"`);
            if (typeof e.value !== 'number' || !Number.isInteger(e.value) || e.value === 0) fail(`${id} effect value invalid`);
            net += weights[e.type as AffixEffectType] * e.value;
            return { type: e.type as AffixEffectType, target: e.target as AffixEffect['target'], value: e.value };
        });
        if (net > 0) fail(`${id} net points must be <= 0, got ${net}`);
        const rw = a.reward as Record<string, unknown>;
        const reward = { titleKey: str(rw?.titleKey, `${id}.reward.titleKey`), collectionPageId: str(rw?.collectionPageId, `${id}.reward.collectionPageId`) };
        if (titles.has(reward.titleKey) || pages.has(reward.collectionPageId)) fail(`${id} reward duplicates another affix`);
        titles.add(reward.titleKey);
        pages.add(reward.collectionPageId);
        return {
            id, nameKey: str(a.nameKey, `${id}.nameKey`), descKey: str(a.descKey, `${id}.descKey`),
            effects, conflicts: Array.isArray(a.conflicts) ? (a.conflicts as string[]) : [], netTenths: net, reward,
        };
    });
    const byId = new Map(affixes.map((x) => [x.id, x]));
    for (const x of affixes) {
        for (const c of x.conflicts) {
            const o = byId.get(c);
            if (!o) fail(`${x.id} conflicts with unknown "${c}"`);
            if (!o.conflicts.includes(x.id)) fail(`conflict ${x.id} <-> ${c} must be symmetric`);
        }
    }
    return {
        enabled: r.enabled, maxSelectCount: max, minClearGrade,
        fullSet: { titleKey: str(r.fullSetTitleKey, 'fullSetTitleKey'), collectionPageId: str(r.fullSetCollectionPageId, 'fullSetCollectionPageId') },
        affixes,
    };
}

/** 資料壞掉時的安全設定：旗標關閉、清單空，不讓整包載入失敗。 */
const DISABLED_CONFIG: ChallengeAffixConfig = {
    enabled: false, maxSelectCount: 1, minClearGrade: 'S',
    fullSet: { titleKey: '', collectionPageId: '' }, affixes: [],
};

/** 載入時的解析錯誤（null＝正常），供啟動檢查與測試讀取。 */
export let CHALLENGE_AFFIX_CONFIG_ERROR: string | null = null;

function loadConfig(): ChallengeAffixConfig {
    try {
        return parseChallengeAffixConfig(challengeJson);
    } catch (e) {
        CHALLENGE_AFFIX_CONFIG_ERROR = e instanceof Error ? e.message : String(e);
        return DISABLED_CONFIG;
    }
}

export const CHALLENGE_AFFIX_CONFIG: ChallengeAffixConfig = loadConfig();

/** feature flag：預設 false */
export function isChallengeAffixEnabled(config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG): boolean {
    return config.enabled;
}

/** 開局可選清單；旗標關閉回空陣列。 */
export function listChallengeChoices(config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG): readonly ChallengeAffix[] {
    return config.enabled ? config.affixes : [];
}

/** 檢查自選：旗標開、存在、不重複、不超量、不衝突。空選擇永遠合法（但旗標關閉時只能是空）。 */
export function checkChallengeChoice(
    ids: readonly string[],
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): ChallengeSelectionCheck {
    if (ids.length === 0) return { ok: true, reason: 'ok' };
    if (!config.enabled) return { ok: false, reason: 'disabled' };
    if (ids.length > config.maxSelectCount) return { ok: false, reason: 'tooMany' };
    const seen = new Set<string>();
    for (const id of ids) {
        if (!config.affixes.some((a) => a.id === id)) return { ok: false, reason: 'unknown', detail: id };
        if (seen.has(id)) return { ok: false, reason: 'duplicate', detail: id };
        seen.add(id);
    }
    for (const id of ids) {
        const a = config.affixes.find((x) => x.id === id) as ChallengeAffix;
        const hit = a.conflicts.find((c) => seen.has(c));
        if (hit) return { ok: false, reason: 'conflict', detail: `${id}<->${hit}` };
    }
    return { ok: true, reason: 'ok' };
}

/** 選定詞綴的效果加總（交給呼叫端套用）；旗標關閉回空加總，旗標開且選擇不合法丟錯。 */
export function challengeTotals(
    ids: readonly string[],
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): AffixTotals {
    if (!config.enabled) return combineAffixEffects([], ACADEMY_AFFIX_CONFIG); // 旗標關閉：回傳空加總，呼叫端不用另外判斷
    const chk = checkChallengeChoice(ids, config);
    if (!chk.ok) fail(`invalid selection (${chk.reason}${chk.detail ? `: ${chk.detail}` : ''})`);
    const pick = config.affixes.filter((a) => ids.includes(a.id));
    return combineAffixEffects(
        pick.map((a) => a.id),
        { ...ACADEMY_AFFIX_CONFIG, affixes: pick.map((a) => ({ ...a, kind: 'challenge' as const, effects: a.effects })) },
    );
}

/** 輪替與挑戰詞綴合併時，各百分比欄位的絕對值上限。 */
export const COMBINED_AFFIX_PCT_CAP = 50;
/** 輪替與挑戰詞綴合併時，因子星數加成（factorStarBonus）的絕對值上限（單位是星，不是百分比）。 */
export const COMBINED_FACTOR_STAR_CAP = 2;

const clampPct = (v: number, cap: number): number => Math.max(-cap, Math.min(cap, v));

/** 把輪替詞綴加總與挑戰詞綴加總相加，並把百分比欄位夾在 ±cap，避免兩邊疊乘失控。 */
export function combineRotatingAndChallenge(
    rotating: AffixTotals,
    challenge: AffixTotals,
    cap: number = COMBINED_AFFIX_PCT_CAP,
): AffixTotals {
    return {
        courseGainPct: {
            strategy: clampPct(rotating.courseGainPct.strategy + challenge.courseGainPct.strategy, cap),
            martial: clampPct(rotating.courseGainPct.martial + challenge.courseGainPct.martial, cap),
            life: clampPct(rotating.courseGainPct.life + challenge.courseGainPct.life, cap),
        },
        fatigueGainPct: clampPct(rotating.fatigueGainPct + challenge.fatigueGainPct, cap),
        injuryRatePct: clampPct(rotating.injuryRatePct + challenge.injuryRatePct, cap),
        factorStarBonus: clampPct(rotating.factorStarBonus + challenge.factorStarBonus, COMBINED_FACTOR_STAR_CAP),
        supportDisabled: rotating.supportDisabled || challenge.supportDisabled,
        summerBiasPct: {
            strategy: clampPct(rotating.summerBiasPct.strategy + challenge.summerBiasPct.strategy, cap),
            martial: clampPct(rotating.summerBiasPct.martial + challenge.summerBiasPct.martial, cap),
        },
        restRecoveryPct: clampPct(rotating.restRecoveryPct + challenge.restRecoveryPct, cap),
        gambleSuccessPct: clampPct(rotating.gambleSuccessPct + challenge.gambleSuccessPct, cap),
    };
}

/** 預告：這組選擇通關後可拿的獎勵（不含已擁有判斷）。 */
export function previewChallengeRewards(
    ids: readonly string[],
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): readonly ChallengeReward[] {
    if (!config.enabled) return [];
    return config.affixes.filter((a) => ids.includes(a.id)).map((a) => a.reward);
}

/**
 * 結業結算。評級達 minClearGrade 才算通關；每個詞綴獎勵只發一次（owned 為已擁有的稱號 key 與圖鑑頁 id）。
 * 累積通關過的詞綴湊滿全套，額外發全套稱號與圖鑑頁（clearedBefore 為先前已通關的詞綴 id）。
 */
export function evaluateChallengeClear(
    ids: readonly string[],
    grade: string,
    owned: { readonly titleKeys: readonly string[]; readonly collectionPageIds: readonly string[] },
    clearedBefore: readonly string[] = [],
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): ChallengeClearResult {
    const none: ChallengeClearResult = { cleared: false, newTitleKeys: [], newCollectionPageIds: [] };
    if (!config.enabled || ids.length === 0) return none;
    if (!checkChallengeChoice(ids, config).ok) return none; // 未知、重複、超量、衝突一律不發獎
    if ((GRADE_RANK[grade] ?? -1) < GRADE_RANK[config.minClearGrade]) return none;
    const titles: string[] = [];
    const pages: string[] = [];
    const give = (r: ChallengeReward): void => {
        if (!owned.titleKeys.includes(r.titleKey) && !titles.includes(r.titleKey)) titles.push(r.titleKey);
        if (!owned.collectionPageIds.includes(r.collectionPageId) && !pages.includes(r.collectionPageId)) pages.push(r.collectionPageId);
    };
    for (const a of config.affixes) if (ids.includes(a.id)) give(a.reward);
    const known = new Set(config.affixes.map((a) => a.id));
    const all = new Set([...clearedBefore.filter((id) => known.has(id)), ...ids]); // 未知 id 不計入全套
    if (config.affixes.every((a) => all.has(a.id))) give(config.fullSet);
    return { cleared: true, newTitleKeys: titles, newCollectionPageIds: pages };
}

/**
 * 學年挑戰詞綴（PM 規則）：第一學年關閉；第二學年起每季挑一個挑戰詞綴。
 * 強度初值 ±5%：效果數值乘上 (1 + strengthSign × initialStrengthPct / 100) 後四捨五入。
 * 季長不寫死，取 ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason（季序由 seasonIndexOf 換算）。
 * 旗標 enabled 預設 false；與開局自選的 CHALLENGE_AFFIX_CONFIG.enabled 兩者都要開才會出。
 * 暫定值（待 PM 校準），數值全放這個設定物件，邏輯裡不寫死。
 */
export interface SeasonChallengeRules {
    readonly enabled: boolean;
    /** 從第幾學年開始出（1 起算）；2 ＝第一學年關閉 */
    readonly startYear: number;
    /** 每季挑幾個（規則為 1） */
    readonly perSeason: number;
    /** 強度初值（百分比） */
    readonly initialStrengthPct: number;
    /** +1 ＝效果加強（難度上升）；-1 ＝效果減弱 */
    readonly strengthSign: 1 | -1;
}

/** 資料：academy-season-challenge-rules.json（數值全在設定檔，這裡只做解析與預設兜底）。 */
export function parseSeasonChallengeRules(raw: unknown): SeasonChallengeRules {
    const r = raw as Record<string, unknown>;
    if (typeof r !== 'object' || r === null) fail('season rules missing');
    if (typeof r.enabled !== 'boolean') fail('season enabled must be boolean');
    if (typeof r.startYear !== 'number' || !Number.isInteger(r.startYear) || r.startYear < 1) fail('season startYear must be integer >= 1');
    if (typeof r.perSeason !== 'number' || !Number.isInteger(r.perSeason) || r.perSeason < 0) fail('season perSeason must be integer >= 0');
    if (typeof r.initialStrengthPct !== 'number' || !Number.isFinite(r.initialStrengthPct)) fail('season initialStrengthPct must be finite');
    if (r.strengthSign !== 1 && r.strengthSign !== -1) fail('season strengthSign must be 1 or -1');
    return {
        enabled: r.enabled, startYear: r.startYear, perSeason: r.perSeason,
        initialStrengthPct: r.initialStrengthPct, strengthSign: r.strengthSign,
    };
}

/** 季規則解析失敗時的安全設定：旗標關閉（與載入失敗時的開局清單行為一致）。 */
const DISABLED_SEASON_RULES: SeasonChallengeRules = {
    enabled: false, startYear: 2, perSeason: 1, initialStrengthPct: 5, strengthSign: 1,
};

/** 季規則載入時的解析錯誤（null＝正常）。 */
export let SEASON_CHALLENGE_RULES_ERROR: string | null = null;

function loadSeasonRules(): SeasonChallengeRules {
    try {
        return parseSeasonChallengeRules(seasonRulesJson);
    } catch (e) {
        SEASON_CHALLENGE_RULES_ERROR = e instanceof Error ? e.message : String(e);
        return DISABLED_SEASON_RULES;
    }
}

export const SEASON_CHALLENGE_RULES: SeasonChallengeRules = loadSeasonRules();

/** 強度縮放後的效果（數值取整；淨點數不另行重算，見 PR 說明） */
export function scaleChallengeEffects(
    effects: readonly AffixEffect[],
    rules: SeasonChallengeRules = SEASON_CHALLENGE_RULES,
): AffixEffect[] {
    const k = 1 + (rules.strengthSign * rules.initialStrengthPct) / 100;
    return effects.map((e) => ({ ...e, value: Math.round(e.value * k) }));
}

/** 目前已接上訓練數值的效果類型（與 challengeTrainGainPct 一致）；其他類型未接，不進季挑戰池。 */
const WIRED_CHALLENGE_EFFECT_TYPES: readonly AffixEffectType[] = ['courseGainPct'];

/** 詞綴至少有一個已接上的效果，才可能被季輪替抽中。 */
export function isWiredChallengeAffix(affix: ChallengeAffix): boolean {
    return affix.effects.some((e) => WIRED_CHALLENGE_EFFECT_TYPES.includes(e.type));
}

/**
 * 某季的挑戰詞綴（沒有就回 null）。依季序在啟用的詞綴清單裡輪替，不重複同一季。
 * seasonIndex 為全局季序（0 起算），turn 用來判斷學年。
 */
export function seasonChallengeOf(
    turn: number,
    rules: SeasonChallengeRules = SEASON_CHALLENGE_RULES,
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): ChallengeAffix | null {
    if (!rules.enabled || !config.enabled || config.affixes.length === 0) return null;
    if (academyYearOf(turn) < rules.startYear) return null;
    const seasonIndex = seasonIndexOf(turn);
    // 只從「效果真的接上訓練」的詞綴抽；池子空了就不出挑戰（PM 裁決 2026-12-16）
    const pool = config.affixes.filter(isWiredChallengeAffix);
    if (pool.length === 0) return null;
    return pool[seasonIndex % pool.length];
}

/** 某季挑戰詞綴的效果加總（已套強度）；沒有挑戰詞綴回空加總。 */
export function seasonChallengeTotals(
    turn: number,
    rules: SeasonChallengeRules = SEASON_CHALLENGE_RULES,
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
): AffixTotals {
    const pick = seasonChallengeOf(turn, rules, config);
    if (!pick) return combineAffixEffects([], ACADEMY_AFFIX_CONFIG);
    return combineAffixEffects(
        [pick.id],
        { ...ACADEMY_AFFIX_CONFIG, affixes: [{ ...pick, kind: 'challenge' as const, effects: scaleChallengeEffects(pick.effects, rules) }] },
    );
}

/** 課程成長分組（資料：academy-challenge-stat-groups.json）：武藝＝武力＋統率、策略＝智力＋政治、生活＝魅力；每項五維屬性只屬於一組。 */
export type ChallengeGainGroup = 'martial' | 'strategy' | 'life';
const CHALLENGE_GAIN_GROUPS: readonly ChallengeGainGroup[] = ['martial', 'strategy', 'life'];
export type ChallengeStatGroups = Readonly<Record<ChallengeGainGroup, readonly AcademyStatKey[]>>;

/** 解析並驗證分組：三組必須剛好涵蓋五維各一次，all 必須等於三組聯集。 */
export function parseChallengeStatGroups(raw: unknown): ChallengeStatGroups {
    const groups = (raw as { groups?: Record<string, unknown> } | null)?.groups;
    if (typeof groups !== 'object' || groups === null) fail('stat groups missing');
    const list = (k: string): AcademyStatKey[] => {
        const v = groups[k];
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) fail(`stat group ${k} must be a string array`);
        return v as AcademyStatKey[];
    };
    const martial = list('martial');
    const strategy = list('strategy');
    const life = list('life');
    const all = list('all');
    const union = [...martial, ...strategy, ...life];
    const unique = new Set(union);
    if (unique.size !== ACADEMY_STAT_KEYS.length || union.length !== ACADEMY_STAT_KEYS.length) fail('each stat must belong to exactly one of martial/strategy/life');
    if (union.some((k) => !(ACADEMY_STAT_KEYS as readonly string[]).includes(k))) fail('unknown stat key in stat groups');
    if (all.length !== union.length || all.some((k) => !unique.has(k))) fail('all must equal the union of martial/strategy/life');
    return { martial, strategy, life };
}

/** 分組資料壞掉時為 null：課程成長不套用挑戰加成（與旗標關閉行為一致）。 */
export let CHALLENGE_STAT_GROUPS_ERROR: string | null = null;

function loadStatGroups(): ChallengeStatGroups | null {
    try {
        return parseChallengeStatGroups(statGroupsJson);
    } catch (e) {
        CHALLENGE_STAT_GROUPS_ERROR = e instanceof Error ? e.message : String(e);
        return null;
    }
}

export const CHALLENGE_STAT_GROUPS: ChallengeStatGroups | null = loadStatGroups();

/** 某個五維屬性所屬的課程成長分組；分組不可用時回 null。 */
export function challengeGainGroupOf(stat: AcademyStatKey, groups: ChallengeStatGroups | null = CHALLENGE_STAT_GROUPS): ChallengeGainGroup | null {
    if (!groups) return null;
    return CHALLENGE_GAIN_GROUPS.find((g) => groups[g].includes(stat)) ?? null;
}

/**
 * 學年挑戰對某次訓練課程成長的百分比（整數，可為負）：季挑戰的 courseGainPct 與輪替詞綴加總，
 * 合併後夾在 ±COMBINED_AFFIX_PCT_CAP。旗標關閉、無季挑戰或無分組時為 0。
 * 只作用在本次訓練的收益倍率，不改屬性既有值；每次訓練只取一次。
 */
export function challengeTrainGainPct(
    turn: number,
    stat: AcademyStatKey,
    rotating: AffixTotals | null = null,
    rules: SeasonChallengeRules = SEASON_CHALLENGE_RULES,
    config: ChallengeAffixConfig = CHALLENGE_AFFIX_CONFIG,
    groups: ChallengeStatGroups | null = CHALLENGE_STAT_GROUPS,
): number {
    const group = challengeGainGroupOf(stat, groups);
    if (!group) return 0;
    const challenge = seasonChallengeTotals(turn, rules, config);
    const base = rotating ?? combineAffixEffects([], ACADEMY_AFFIX_CONFIG);
    return combineRotatingAndChallenge(base, challenge).courseGainPct[group];
}
