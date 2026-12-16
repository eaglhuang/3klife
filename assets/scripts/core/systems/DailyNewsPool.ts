// @spec-source → 三國日報（PROG-2-1170）插槽句型；句型池擴充（PROG-11223）
/**
 * DailyNewsPool — 三國日報的句型池（純邏輯，不依賴 cc）。
 *
 * 規則：每則日報的行為與結果由句型池抽一則模板；模板依「季節」與「玩家近況」篩選，
 * 抽中後避開最近用過的模板（跨日也記），避免連續重複。
 *
 * 資料：模板清單在 resources/data/daily-news-pool.json，句子文字在 resources/i18n/parts/T1.<lang>.json。
 * 本模組只讀 zh-TW 句子（核心組出 zh-TW 原文）；其餘語系由畫面用 key＋參數查表。
 *
 * Unity 對照：像一張帶條件的 WeightedRandom 表，抽前先過濾條件、再排除最近用過的項目。
 */
import poolData from '../../../resources/data/daily-news-pool.json';
import zhTWParts from '../../../resources/i18n/parts/T1.zh-TW.json';
import type { DailyNewsType, PlayerLogEntry } from './DailyNewsEngine';
import type { RandomSource } from './GeneralAging';

export type NewsSeason = 'spring' | 'summer' | 'autumn' | 'winter';

/** 玩家近況條件（由最近 24h 的行為 Log 與名冊人數推出） */
export type NewsCondition = 'recentWin' | 'recentLoss' | 'resourceLow' | 'idle' | 'hasOthers' | 'manyGenerals';

export interface NewsTemplate {
    id: string;
    type: DailyNewsType;
    /** 限定季節；缺省＝任何季節 */
    seasons?: readonly NewsSeason[];
    /** 需要同時成立的玩家近況；缺省＝無條件 */
    requires?: readonly NewsCondition[];
}

export interface NewsPoolContext {
    season: NewsSeason;
    conditions: ReadonlySet<NewsCondition>;
}

/** 句型池（資料檔） */
export const NEWS_POOL: readonly NewsTemplate[] = (poolData as { templates: NewsTemplate[] }).templates;

/** 跨日記住最近用過的模板數（避免隔天又抽到同一句） */
export const NEWS_RECENT_LIMIT = 12;

/** 由登入日（YYYY-MM-DD）推季節：3–5 春、6–8 夏、9–11 秋、12–2 冬；格式不對時當春 */
export function newsSeasonOf(day: string): NewsSeason {
    const month = Number(day.slice(5, 7));
    if (month >= 3 && month <= 5) return 'spring';
    if (month >= 6 && month <= 8) return 'summer';
    if (month >= 9 && month <= 11) return 'autumn';
    if (month === 12 || month === 1 || month === 2) return 'winter';
    return 'spring';
}

/** 由近 24h 的行為 Log 與名冊人數推出玩家近況 */
export function newsConditionsOf(recentLogs: readonly PlayerLogEntry[], generalCount: number): Set<NewsCondition> {
    const types = new Set(recentLogs.map((log) => log.type));
    const conditions = new Set<NewsCondition>();
    if (types.has('BATTLE_WIN') || types.has('DUEL_WIN')) conditions.add('recentWin');
    if (types.has('BATTLE_LOSE') || types.has('DUEL_LOSE')) conditions.add('recentLoss');
    if (types.has('RESOURCE_LOW')) conditions.add('resourceLow');
    if (recentLogs.every((log) => log.type === 'IDLE_LONG')) conditions.add('idle');
    if (generalCount >= 2) conditions.add('hasOthers');
    if (generalCount >= 5) conditions.add('manyGenerals');
    return conditions;
}

/** 條件篩選：類型相符、季節相符（或不限）、近況條件全部成立 */
export function filterNewsTemplates(pool: readonly NewsTemplate[], type: DailyNewsType, ctx: NewsPoolContext): NewsTemplate[] {
    return pool.filter((t) => t.type === type
        && (!t.seasons || t.seasons.includes(ctx.season))
        && (t.requires ?? []).every((c) => ctx.conditions.has(c)));
}

/**
 * 抽一則模板：先篩條件，再排除 recentIds 裡的模板；全部都近期用過時，排除最後一則後抽。
 * 符合條件的模板為空時回 null（呼叫端退回舊句型）。
 */
export function pickNewsTemplate(
    pool: readonly NewsTemplate[],
    type: DailyNewsType,
    ctx: NewsPoolContext,
    random: RandomSource,
    recentIds: readonly string[],
): NewsTemplate | null {
    const eligible = filterNewsTemplates(pool, type, ctx);
    if (eligible.length === 0) return null;
    const fresh = eligible.filter((t) => !recentIds.includes(t.id));
    const last = recentIds[recentIds.length - 1];
    const candidates = fresh.length > 0 ? fresh : (eligible.filter((t) => t.id !== last).length > 0 ? eligible.filter((t) => t.id !== last) : eligible);
    return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}

/** 句子的查表 key（畫面用；與 parts 檔的 key 相同） */
export function newsTemplateKey(id: string, part: 'ACTION' | 'RESULT'): string {
    return `UI_DAILY_NEWS_POOL_${id}_${part}`;
}

/** 模板的 zh-TW 原文（缺 key 時為空字串） */
export function newsTemplateText(id: string, part: 'ACTION' | 'RESULT'): string {
    return (zhTWParts as Record<string, string>)[newsTemplateKey(id, part)] ?? '';
}
