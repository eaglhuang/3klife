/**
 * StatLayers — 武將五維「兩層數值」的唯一換算處（純邏輯，不依賴 cc）
 *
 * 存檔裡同一組欄位有三種尺度（不改存檔，只在讀出時換算）：
 * - percent：名將、轉蛋、未結業孩子。str～cha 是百分制（天生根基）。
 * - academy：學府畢業生。str～cha 是大數值（實力，0～500），沒有 prowess。
 * - nurture：舊培育畢業生。str～cha 是百分制資質，prowess 是大數值（戰場值 = prowess ÷ 2）。
 *
 * 換出三種值：
 * - 戰鬥值（battleStatOf / battleView）：戰場與戰場推演用，上限 BATTLE_STAT_CAP。
 * - 百分制值（percentStatOf / percentView）：戰場外的計算用（內政、戰力、遺傳、稀有度…），上限同上。
 * - 實力值（powerStatOf）：戰場外畫面顯示用 = 百分制值 × POWER_PER_BATTLE_STAT，上限 POWER_DISPLAY_CAP。
 *
 * 戰鬥值與百分制值只有舊培育畢業生不同（戰場外每項）：
 * - 有畢業快照：max(快照 prowess ÷ 2, 天生資質) + 事件總增量 ÷ 2，下限 天生資質 − 5、上限 120。
 *   事件總增量 = 現在 prowess − 快照 prowess（快照來自培育紀錄，由 setGraduationSnapshotSource 接線，不另存欄位）。
 * - 沒有快照：取「prowess ÷ 2」與天生資質較高者（沒練到＝0 的沿用資質）。
 *
 * Unity 對照：像一個靜態的 StatConverter，ScriptableObject 裡的原始值不動，讀的人一律經過它。
 */
import { mergeAcademyRaw, statMergeFlagged } from './StatMerge';
import type { GeneralConfig } from '../models/GeneralUnit';

/** 學府實力值 → 戰鬥值的除數；名將百分制 → 畫面實力值的乘數 */
export const POWER_PER_BATTLE_STAT = 3.02;
/** 舊培育實力層 → 戰鬥值的除數（維持原戰場行為） */
export const NURTURE_PROWESS_PER_BATTLE_STAT = 2;
/** 單項戰鬥值上限 */
export const BATTLE_STAT_CAP = 120;
/** 畫面實力值上限（戰鬥值上限換成實力值，超過的畫面一起截） */
export const POWER_DISPLAY_CAP = Math.floor(BATTLE_STAT_CAP * POWER_PER_BATTLE_STAT);
/** 舊培育畢業生：畢業後的負面事件最多讓戰場外數值低於天生資質這麼多 */
export const APTITUDE_FLOOR_SLACK = 5;
/** 大數值存檔欄位的硬天花板（學府單項上限） */
const STORED_POWER_MAX = 500;

export type LayeredStatKey = 'str' | 'int' | 'lea' | 'pol' | 'cha';
export const LAYERED_STAT_KEYS: readonly LayeredStatKey[] = ['str', 'int', 'lea', 'pol', 'cha'];

/** battle＝已換算過的戰場物件（不落盤），避免二次換算 */
export type StatLayer = 'percent' | 'academy' | 'nurture' | 'battle';

type Loose = Record<string, unknown> & {
    id?: string;
    prowess?: Partial<Record<string, unknown>>;
    stats?: Partial<Record<string, unknown>>;
    dualLayerStats?: Partial<Record<string, Record<string, unknown>>>;
    graduationRating?: unknown;
    academyGradSettled?: unknown;
    oathGift?: { kind?: unknown; stat?: unknown; bonus?: unknown };
    statLayer?: unknown;
};

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const loose = (g: object): Loose => g as unknown as Loose;

function storedOf(g: Loose, key: string): number | undefined {
    return num(g[key]) ?? num(g.stats?.[key]);
}

const warnedIds = new Set<string>();
let warn: (message: string) => void = (message) => console.warn(message);
/** 測試用：改接 log 並清掉「已記過」清單 */
export function setStatLayerLogger(logger: (message: string) => void): void {
    warn = logger;
    warnedIds.clear();
}

/** 取某武將培育畢業當下的 prowess（紀錄列的 final_stats_json）；查無回 undefined */
export type GraduationSnapshotSource = (generalId: string) => string | undefined;
let snapshotSource: GraduationSnapshotSource | undefined;
/** 由組裝服務的地方接一次；沒接（純函式呼叫端、工具腳本）就走「沒有快照」的算法 */
export function setGraduationSnapshotSource(source: GraduationSnapshotSource | undefined): void {
    snapshotSource = source;
}

function snapshotProwessOf(g: Loose, key: LayeredStatKey): number | undefined {
    const json = g.id === undefined ? undefined : snapshotSource?.(g.id);
    if (!json) return undefined;
    try {
        return num((JSON.parse(json) as Partial<Record<string, unknown>> | null)?.[key]);
    } catch {
        return undefined;
    }
}

export function statLayerOf(general: object): StatLayer {
    const g = loose(general);
    if (g.statLayer === 'battle') return 'battle';
    if (g.prowess && LAYERED_STAT_KEYS.some((k) => num(g.prowess?.[k]) !== undefined)) return 'nurture';
    if (g.graduationRating || g.academyGradSettled === true) return 'academy';
    // 很舊的存檔沒有任何結業標記：百分制不可能超過戰鬥值上限，超過就當大數值讀（不改存檔）
    if (LAYERED_STAT_KEYS.some((k) => (storedOf(g, k) ?? 0) > BATTLE_STAT_CAP)) {
        const id = String(g.id ?? '?');
        if (!warnedIds.has(id)) {
            warnedIds.add(id);
            warn(`[StatLayers] 武將 ${id} 沒有結業標記但五維超過 ${BATTLE_STAT_CAP}，讀出時當大數值換算（存檔不改）`);
        }
        return 'academy';
    }
    return 'percent';
}

/** 舊培育畢業生的天生資質：名冊原欄位與屬性頁顯示的根基取高者 */
function nurtureAptitudeOf(g: Loose, key: LayeredStatKey): number | undefined {
    const stored = storedOf(g, key);
    const layer = g.dualLayerStats?.[key];
    const innate = num(layer?.current) ?? num(layer?.base);
    if (stored === undefined || innate === undefined) return stored ?? innate;
    return Math.max(stored, innate);
}

/** 未取整、未截頂的戰鬥值；缺值回 undefined */
function rawBattleStat(g: Loose, key: LayeredStatKey, layer: StatLayer): number | undefined {
    if (layer === 'nurture') {
        const prowess = num(g.prowess?.[key]);
        if (prowess !== undefined) return prowess / NURTURE_PROWESS_PER_BATTLE_STAT;
        return storedOf(g, key);
    }
    const stored = storedOf(g, key);
    if (stored === undefined) return undefined;
    return layer === 'academy' ? stored / POWER_PER_BATTLE_STAT : stored;
}

/**
 * 畢業後的結義贈禮同時加了 prowess（算在事件增量裡）與屬性頁根基：回傳根基裡重複的那一份。
 * 畢業前收的贈禮名冊原欄位也有加（根基沒有高出原欄位），回 0。
 */
function giftCountedInEvents(g: Loose, key: LayeredStatKey): number {
    const gift = g.oathGift;
    if (gift?.kind !== 'stat' || gift.stat !== key) return 0;
    const stored = storedOf(g, key);
    const aptitude = nurtureAptitudeOf(g, key);
    if (stored === undefined || aptitude === undefined) return 0;
    return Math.max(0, Math.min(aptitude - stored, num(gift.bonus) ?? 0));
}

/** 戰場外未取整、未截頂的百分制值：公式見檔頭；舊培育畢業生以外同戰鬥值 */
function rawPercentStat(g: Loose, key: LayeredStatKey, layer: StatLayer): number | undefined {
    const raw = rawBattleStat(g, key, layer);
    if (layer !== 'nurture') return raw;
    const aptitude = nurtureAptitudeOf(g, key);
    if (raw === undefined || aptitude === undefined) return raw ?? aptitude;
    const prowess = num(g.prowess?.[key]);
    const snapshot = prowess === undefined ? undefined : snapshotProwessOf(g, key);
    if (prowess === undefined || snapshot === undefined) return Math.max(raw, aptitude);
    const root = aptitude - giftCountedInEvents(g, key);
    const eventDelta = (prowess - snapshot) / NURTURE_PROWESS_PER_BATTLE_STAT;
    const value = Math.max(snapshot / NURTURE_PROWESS_PER_BATTLE_STAT, root) + eventDelta;
    return Math.max(root - APTITUDE_FLOOR_SLACK, value);
}

/** ?statMerge=1：培育／學府結業生遺傳給下一代的是出生天賦；沒開、不是結業生、沒有天賦紀錄回 undefined */
export function birthTalentOf(general: object, key: LayeredStatKey): number | undefined {
    if (!statMergeFlagged() || statLayerOf(general) === 'percent') return undefined;
    const layer = loose(general).dualLayerStats?.[key];
    const innate = num(layer?.current) ?? num(layer?.base);
    return innate === undefined ? undefined : Math.min(BATTLE_STAT_CAP, innate);
}

/**
 * 戰鬥值（百分制尺度）。multiplier 是巔峰期倍率（只有舊培育的實力層會用到）。
 * percent 層在上限以內原樣回傳，名將結果與換算前完全相同。
 */
export function battleStatOf(general: object, key: LayeredStatKey, multiplier = 1): number | undefined {
    const layer = statLayerOf(general);
    let raw = rawBattleStat(loose(general), key, layer);
    if (raw === undefined) return undefined;
    if (layer === 'nurture' && loose(general).academyGradSettled === true && statMergeFlagged()) {
        raw = mergeAcademyRaw(raw, storedOf(loose(general), key), POWER_PER_BATTLE_STAT);
    }
    const scaled = layer === 'academy' || (layer === 'nurture' && num(loose(general).prowess?.[key]) !== undefined);
    // 先截頂再乘巔峰倍率，超過上限的武將過峰後一樣會下降
    const value = scaled ? Math.round(Math.min(BATTLE_STAT_CAP, raw) * multiplier) : raw;
    return Math.min(BATTLE_STAT_CAP, value);
}

/** 戰場外計算用的百分制值（舊培育畢業生取實力層與天生資質較高者） */
export function percentStatOf(general: object, key: LayeredStatKey): number | undefined {
    const layer = statLayerOf(general);
    if (layer !== 'nurture') return battleStatOf(general, key);
    const raw = rawPercentStat(loose(general), key, layer);
    return raw === undefined ? undefined : Math.min(BATTLE_STAT_CAP, Math.round(raw));
}

/** 百分制值換成實力值（共用算法，StatPower 讀這裡）：× POWER_PER_BATTLE_STAT 取整，不截頂（真實值；戰場上限另標） */
export function percentToPower(percent: number): number {
    return Math.round(percent * POWER_PER_BATTLE_STAT);
}

/** 戰力分數取整（畫面顯示用） */
export function roundPower(value: number): number {
    return Math.round(value);
}

/** 畫面顯示的實力值（真實值，不截頂；超過戰場上限請另用 battleCapNote 標註） */
export function powerStatOf(general: object, key: LayeredStatKey): number | undefined {
    const layer = statLayerOf(general);
    if (layer === 'academy') return storedOf(loose(general), key);
    const raw = rawPercentStat(loose(general), key, layer);
    return raw === undefined ? undefined : Math.round(raw * POWER_PER_BATTLE_STAT);
}

/** 已是戰鬥值（戰場單位身上的數字）→ 畫面實力值 */
export function toPower(battleValue: number): number {
    return Math.min(POWER_DISPLAY_CAP, Math.round(battleValue * POWER_PER_BATTLE_STAT));
}

/** 被截頂時在數字旁邊標的字；翻譯鍵未落地時用中文備援 */
export const STAT_CAPPED_KEY = 'ui.general.stat.capped';
export type CappedLookup = (key: string) => string;
function cappedMark(lookup?: CappedLookup): string {
    const text = lookup?.(STAT_CAPPED_KEY);
    return text && text !== STAT_CAPPED_KEY ? text : '滿';
}

/** 某一項的顯示文字（實力值，只回數字）；缺值回 undefined */
export function powerStatText(general: object, key: LayeredStatKey): string | undefined {
    const value = powerStatOf(general, key);
    return value === undefined ? undefined : String(value);
}

/** 畫面一格的實力值＋上限標註：寬欄「500（戰場上限 362）」，窄欄「500*」（該頁需配一行說明）；沒超過就只有數字 */
export function powerStatDisplay(general: object, key: LayeredStatKey, lookup?: CappedLookup, style: 'inline' | 'star' = 'inline'): string | undefined {
    const value = powerStatText(general, key);
    if (value === undefined) return undefined;
    if (!isStatCapped(general, key)) return value;
    return style === 'star' ? `${value}*` : `${value}（${battleCapNote(general, key, lookup)}）`;
}

/** 戰場上限的數字（畫面標註用，等於戰場能顯示的最大實力值） */
export const BATTLE_CAP_DISPLAY = POWER_DISPLAY_CAP;
/**
 * 學府尺度（實力值）的五維哪幾項超過戰場上限，回一行「武力、智力：戰場上限 362」；都沒超過回 undefined。
 * 結業頁與上課頁共用；stats 傳畫面上顯示的那組實力值。
 */
export function academyCapLine(
    stats: Readonly<Record<string, number>>,
    nameOf: (key: string) => string,
    lookup?: CappedLookup,
): string | undefined {
    const over = Object.keys(stats).filter((key) => stats[key] > BATTLE_CAP_DISPLAY);
    return over.length > 0 ? `${over.map(nameOf).join('、')}：${battleCapText(lookup)}` : undefined;
}

/** 超過戰場上限時旁邊標的小字（「戰場上限 362」）；沒超過回 undefined。翻譯鍵未落地用中文備援 */
export const BATTLE_CAP_KEY = 'ui.general.stat.battle_cap';
export function battleCapNote(general: object, key: LayeredStatKey, lookup?: CappedLookup): string | undefined {
    return isStatCapped(general, key) ? battleCapText(lookup) : undefined;
}

/** 「戰場上限 362」文字（不看數值；呼叫端已判定超過時用）；翻譯鍵未落地用中文備援 */
export function battleCapText(lookup?: CappedLookup): string {
    const text = lookup?.(BATTLE_CAP_KEY);
    const template = text && text !== BATTLE_CAP_KEY ? text : '戰場上限 {0}';
    return template.replace('{0}', String(BATTLE_CAP_DISPLAY));
}

/** 窄欄用 `500*` 時配的說明行（「* 超過戰場上限 362」）；翻譯鍵未落地用中文備援 */
export function battleCapStarNote(lookup?: CappedLookup): string {
    const key = 'ui.general.stat.battle_cap_note';
    const text = lookup?.(key);
    return (text && text !== key ? text : '* 超過戰場上限 {0}').replace('{0}', String(BATTLE_CAP_DISPLAY));
}

/** 戰場單位數值的顯示文字（碰到上限即標「滿」） */
export function battlePowerText(battleValue: number, lookup?: CappedLookup): string {
    const value = toPower(battleValue);
    return battleValue >= BATTLE_STAT_CAP ? `${value} ${cappedMark(lookup)}` : String(value);
}

/** 這一項的實力值是否超過戰場上限（超過時畫面標「戰場上限」，數值本身仍是真實值） */
export function isStatCapped(general: object, key: LayeredStatKey): boolean {
    return (powerStatOf(general, key) ?? 0) > POWER_DISPLAY_CAP;
}

/** 名冊裡有沒有任何人、任何一項實力值超過戰場上限（名冊底部說明是否顯示） */
export function anyStatCapped(generals: readonly object[]): boolean {
    return generals.some((general) => LAYERED_STAT_KEYS.some((key) => isStatCapped(general, key)));
}

/** 天生根基（百分制）：只在名冊／屬性頁顯示；大數值層讀 dualLayerStats，沒有就是 undefined */
export function innateStatOf(general: object, key: LayeredStatKey): number | undefined {
    const g = loose(general);
    const layer = g.dualLayerStats?.[key];
    const innate = num(layer?.current) ?? num(layer?.base);
    if (innate !== undefined) return innate;
    return statLayerOf(g) === 'academy' ? undefined : storedOf(g, key);
}

/**
 * 給戰場外計算用的唯讀複本：str～cha（含巢狀 stats）換成百分制值。
 * 不需要換算的武將原物件回傳。複本帶 statLayer='battle'（已換算、不可再換），禁止寫回名冊或存檔，
 * 也不可拿去組戰場物件（戰場用 battleView 或原始名冊資料）。
 */
export function percentView<T extends object>(general: T): T {
    return convertedView(general, percentStatOf);
}

/** 同 percentView，但值是戰場與戰場推演用的戰鬥值 */
export function battleView<T extends object>(general: T): T {
    return convertedView(general, battleStatOf);
}

function convertedView<T extends object>(general: T, statOf: (g: object, key: LayeredStatKey) => number | undefined): T {
    const layer = statLayerOf(general);
    if (layer === 'battle') return general;
    const g = loose(general);
    if (layer === 'percent' && LAYERED_STAT_KEYS.every((k) => (storedOf(g, k) ?? 0) <= BATTLE_STAT_CAP)) return general;
    const view: Loose = { ...g, statLayer: 'battle' };
    const nested = g.stats ? { ...g.stats } : undefined;
    for (const key of LAYERED_STAT_KEYS) {
        const value = statOf(g, key);
        if (value === undefined) continue;
        view[key] = value;
        if (nested) nested[key] = value;
    }
    if (nested) view.stats = nested;
    return view as unknown as T;
}

/**
 * 百分制的加成（事件、祝福）套到任何一層：大數值層換算後寫回，回傳新物件（沒有變化時回傳原物件）。
 * percentCap 是該事件的百分制上限；正向加成絕不把原值變小。
 */
export function addPercentBonus<T extends object>(general: T, key: LayeredStatKey, bonus: number, percentCap?: number): T {
    const g = loose(general);
    const layer = statLayerOf(g);
    if (layer === 'battle' || bonus === 0) return general;
    const prowess = layer === 'nurture' ? num(g.prowess?.[key]) : undefined;
    const factor = prowess !== undefined ? NURTURE_PROWESS_PER_BATTLE_STAT : layer === 'academy' ? POWER_PER_BATTLE_STAT : 1;
    const current = prowess ?? storedOf(g, key) ?? 0;
    const ceiling = percentCap !== undefined
        ? Math.round(percentCap * factor)
        : layer === 'academy' ? STORED_POWER_MAX : Number.POSITIVE_INFINITY;
    const target = current + Math.round(bonus * factor);
    const next = bonus > 0 ? Math.max(current, Math.min(ceiling, target)) : Math.max(0, target);
    if (next === current) return general;
    const out: Loose = { ...g };
    if (prowess !== undefined) {
        out.prowess = { ...g.prowess, [key]: next };
    } else {
        out[key] = next;
        if (layer === 'academy' && num(g.stats?.[key]) !== undefined) out.stats = { ...g.stats, [key]: next };
    }
    const dual = g.dualLayerStats?.[key];
    if (layer !== 'percent' && dual && num(dual.prowess) !== undefined) {
        out.dualLayerStats = { ...g.dualLayerStats, [key]: { ...dual, prowess: next } };
    }
    return out as unknown as T;
}

/** 給 GeneralConfig 使用端的型別便利 */
export type LayeredGeneral = GeneralConfig & { prowess?: Partial<Record<LayeredStatKey, number>> };
