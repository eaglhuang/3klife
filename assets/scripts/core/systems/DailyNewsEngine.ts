// @spec-source → 留存系統.md §F「三國日報事件引擎」；§E #8「三國日報」、#9「插槽式敘事引擎」；§G 劇本（PROG-2-1169）
/**
 * DailyNewsEngine — 三國日報（純邏輯，不依賴 cc）
 *
 * 規則：每次登入取玩家前 24h 的行為 Log，依觸發表挑事件類型，
 * 以 [角色]+[情緒]+[行為]+[結果] 插槽模板拼出 1~3 條個人化日報。
 *
 * 照規格：觸發表、每次 1~3 條、復仇取回 5%~20%、代勞情緒「得意」、復仇情緒「憤怒」。
 * 暫定：其餘事件的情緒、代勞任務名、團購物品、特訓屬性與 +1~3、離線社交對象字串；
 *       同一次登入不重複出同類事件；24h 內沒有任何 Log 視為 IDLE_LONG。
 * 復仇取回（RET-05）：只提供換算函式；發獎與消耗紀錄在 GameSession.claimRevengeRecovery。
 * 不做：不接 UI 與 Daily_News 存檔。
 *
 * Unity 對照：像登入時跑一次的 static 事件生成器，吃 Log 清單與亂數，回傳日報資料，不改輸入。
 */

import { mentionsBrew } from './AdultGate';
import { newsLineText } from './NewsEmotionFace';
import type { RandomSource } from './GeneralAging';
import { loginDayOf } from './LoginStreak';
import {
    pickNewsTemplate, NEWS_POOL, NEWS_RECENT_LIMIT, newsConditionsOf, newsSeasonOf, newsTemplateKey, newsTemplateText,
    type NewsSeason, type NewsTemplate,
} from './DailyNewsPool';
import { normalizeWorldNewsState, takeWorldNewsForDay, type WorldNewsState } from './DailyWorldNews';
import { dailyRumorNews } from './DailyRumorNews';
import { dailyLordNews, normalizeSeasonDeeds, toLordNewsLocale, type SeasonDeeds } from './DailyLordNews';

export type PlayerLogType =
    | 'BATTLE_WIN' | 'BATTLE_LOSE' | 'RESOURCE_LOW'
    | 'GACHA_FAIL' | 'GACHA_SUCCESS' | 'GENERAL_RETIRE'
    | 'GENERAL_BORN' | 'TALLY_UPGRADE' | 'DUEL_WIN' | 'DUEL_LOSE'
    | 'LOYALTY_DROP' | 'IDLE_LONG';

export type DailyNewsType =
    | 'COMFORT' | 'REVENGE' | 'AUTO_TASK' | 'OFFLINE_SOCIAL'
    | 'TRAINING' | 'GOSSIP' | 'SHOPPING' | 'WORLD' | 'RUMOR' | 'LORD';

export interface NarrativeSlot {
    character: string;
    emotion: string;
    action: string;
    result: string;
    /** 選填：行為／結果的查表 key 與參數（PROG-2-1501）；畫面用 key＋參數取譯文，缺譯文退回 action／result（zh-TW）。 */
    actionKey?: string;
    actionArgs?: string[];
    resultKey?: string;
    resultArgs?: string[];
}

export interface DailyNewsItem extends NarrativeSlot {
    type: DailyNewsType;
    /** 復仇取回百分比（RET-05），只有 REVENGE 條目帶；與文字裡的百分比是同一個值 */
    pct?: number;
    /** 句型池的模板 id（PROG-11223）；沒走句型池的條目不帶 */
    templateId?: string;
}

export interface PlayerLogEntry {
    type: PlayerLogType;
    /** 發生時間（ms） */
    at: number;
    /** RESOURCE_LOW 等事件損失的資源名，例如「糧草」 */
    resource?: string;
    /** 損失數量（RET-05）：RESOURCE_LOW 為當時的缺口，沒有數量的舊紀錄不帶此欄 */
    amount?: number;
}

export interface DailyNewsGeneral {
    name: string;
    /** 滿 18 才是 true；沒帶＝年齡不明，不選酒類句子 */
    adult?: boolean;
}

export const NEWS_TRIGGER_TABLE: Readonly<Record<PlayerLogType, readonly DailyNewsType[]>> = {
    BATTLE_LOSE: ['COMFORT', 'REVENGE'],
    RESOURCE_LOW: ['REVENGE', 'SHOPPING'],
    GACHA_FAIL: ['COMFORT', 'GOSSIP'],
    GACHA_SUCCESS: ['GOSSIP'],
    BATTLE_WIN: ['TRAINING', 'OFFLINE_SOCIAL'],
    GENERAL_RETIRE: ['COMFORT'],
    GENERAL_BORN: ['GOSSIP'],
    TALLY_UPGRADE: ['TRAINING'],
    DUEL_WIN: ['OFFLINE_SOCIAL'],
    DUEL_LOSE: ['COMFORT', 'REVENGE'],
    LOYALTY_DROP: ['COMFORT'],
    IDLE_LONG: ['AUTO_TASK', 'SHOPPING'],
};

export const DAILY_NEWS_COUNT = { min: 1, max: 3 } as const;
export const DAILY_NEWS_LOG_WINDOW_MS = 24 * 60 * 60 * 1000;
export const REVENGE_RECOVER_PCT = { min: 5, max: 20 } as const;
export const DEFAULT_LOST_RESOURCE = '糧草';

/** 日報插槽句型的 zh-TW 原文（PROG-2-1501）；{0}、{1} 為位置參數，與 zh-TW.json 的 UI_DAILY_NEWS_* 同名 key 一致。 */
export const DAILY_NEWS_TEMPLATE = {
    REVENGE_ACTION: '帶隊反搶昨日失去的{0}',
    REVENGE_RESULT: '取回了 {0}% 的{1}！',
    AUTO_TASK_ACTION: '自動幫你完成了「{0}」',
    AUTO_TASK_RESULT: '主公日理萬機，小事就交給我吧。',
    OFFLINE_SOCIAL_ACTION: '在路邊遇到了{0}的 {1}',
    OFFLINE_SOCIAL_RESULT: '切磋後獲得經驗！',
    TRAINING_ACTION: '離線期間自行練功',
    TRAINING_RESULT: '{0} +{1}！',
    GOSSIP_ACTION: '和{0}在營中閒聊',
    GOSSIP_RESULT: '傳出了一則趣聞。',
} as const;

/** 情緒的查表 key；只列有 key 化的類型，其餘仍是 zh-TW（PROG-2-1501） */
export const DAILY_NEWS_EMOTION_KEY: Partial<Readonly<Record<DailyNewsType, string>>> = {
    REVENGE: 'UI_DAILY_NEWS_EMOTION_REVENGE',
    AUTO_TASK: 'UI_DAILY_NEWS_EMOTION_AUTO_TASK',
    OFFLINE_SOCIAL: 'UI_DAILY_NEWS_EMOTION_OFFLINE_SOCIAL',
    TRAINING: 'UI_DAILY_NEWS_EMOTION_TRAINING',
    GOSSIP: 'UI_DAILY_NEWS_EMOTION_GOSSIP',
};

/** 依序把 {0}、{1} 換成參數；參數不足時保留原佔位符 */
function fillTemplate(template: string, args: readonly string[]): string {
    return args.reduce((text, arg, i) => text.split(`{${i}}`).join(arg), template);
}

/** 有 key 化的插槽：文字由句型加參數組成，同時回傳 key 與參數給畫面查表 */
function keyedNarrative(
    character: string,
    emotion: string,
    prefix: 'REVENGE' | 'AUTO_TASK' | 'OFFLINE_SOCIAL' | 'TRAINING' | 'GOSSIP',
    actionArgs: string[],
    resultArgs: string[],
): NarrativeSlot {
    const actionKey = `UI_DAILY_NEWS_${prefix}_ACTION`;
    const resultKey = `UI_DAILY_NEWS_${prefix}_RESULT`;
    return {
        character,
        emotion,
        action: fillTemplate(DAILY_NEWS_TEMPLATE[`${prefix}_ACTION`], actionArgs),
        result: fillTemplate(DAILY_NEWS_TEMPLATE[`${prefix}_RESULT`], resultArgs),
        actionKey,
        actionArgs,
        resultKey,
        resultArgs,
    };
}

/** 擲一次復仇取回百分比（RET-05），範圍 5~20 */
export function rollRevengePct(random: RandomSource): number {
    return intBetween(REVENGE_RECOVER_PCT.min, REVENGE_RECOVER_PCT.max, random);
}

/** 讀檔用：只保留 5~20 的整數百分比 */
export function normalizeRevengePct(raw: unknown): { pct?: number } {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= REVENGE_RECOVER_PCT.min && raw <= REVENGE_RECOVER_PCT.max ? { pct: raw } : {};
}

/** 復仇取回數量（RET-05）：損失 × 百分比，百分比夾在 5%~20%，結果向下取整。 */
export function revengeRecoverAmount(lost: number, pct: number): number {
    if (!Number.isFinite(lost) || lost <= 0) return 0;
    const safePct = Number.isFinite(pct) ? Math.min(REVENGE_RECOVER_PCT.max, Math.max(REVENGE_RECOVER_PCT.min, pct)) : REVENGE_RECOVER_PCT.min;
    return Math.floor(lost * safePct / 100);
}

/** 各事件的情緒（AUTO_TASK、REVENGE 照規格，其餘暫定） */
export const DAILY_NEWS_EMOTION: Readonly<Record<DailyNewsType, string>> = {
    COMFORT: '擔憂',
    REVENGE: '憤怒',
    AUTO_TASK: '得意',
    OFFLINE_SOCIAL: '開心',
    TRAINING: '淡定',
    GOSSIP: '開心',
    SHOPPING: '開心',
    WORLD: '見聞',
    RUMOR: '好奇',
    LORD: '議論',
};

/** 暫定字串池 */
export const AUTO_TASK_NAMES: readonly string[] = ['巡視城防', '整理軍糧', '操練新兵', '收取市稅'];
export const SHOPPING_ITEMS: readonly string[] = ['一壺好酒', '一把舊扇', '幾包乾糧', '一匹布料'];
export const TRAINING_STATS: readonly string[] = ['武力', '智力', '統率', '政治', '魅力'];
export const TRAINING_VALUE = { min: 1, max: 3 } as const;
export const OFFLINE_SOCIAL_OTHER_PLAYER = '另一位主公';

function pick<T>(list: readonly T[], random: RandomSource): T {
    return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** 這位能收到的採買物：未成年與年齡不明拿掉酒 */
function shoppingItemsFor(general: DailyNewsGeneral): readonly string[] {
    return general.adult === true ? SHOPPING_ITEMS : SHOPPING_ITEMS.filter((item) => !mentionsBrew(item));
}

function isBrewTemplate(t: NewsTemplate): boolean {
    return mentionsBrew(newsTemplateText(t.id, 'ACTION') + newsTemplateText(t.id, 'RESULT'));
}

function intBetween(min: number, max: number, random: RandomSource): number {
    return min + Math.min(max - min, Math.floor(random() * (max - min + 1)));
}

/** 單挑結果轉行為紀錄（PROG-2-1172）：單挑成立且分出勝負才記；拒絕單挑或平手回 null */
export function duelLogType(duelResult: string, accepted: boolean): PlayerLogType | null {
    if (!accepted) return null;
    if (duelResult === 'player-win') return 'DUEL_WIN';
    if (duelResult === 'enemy-win') return 'DUEL_LOSE';
    return null;
}

/** 頭條：「三國日報 —— {Date}」，Date 為 YYYY-MM-DD（本地時間） */
export function dailyNewsTitle(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `三國日報 —— ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 前 24h 的 Log；一筆都沒有時視為 IDLE_LONG */
export function recentLogs(logs: readonly PlayerLogEntry[], now: number): PlayerLogEntry[] {
    const recent = logs.filter((log) => log.at <= now && now - log.at <= DAILY_NEWS_LOG_WINDOW_MS);
    return recent.length > 0 ? recent : [{ type: 'IDLE_LONG', at: now }];
}

/** 由 Log 推出的候選事件類型（去重，依 Log 出現順序） */
export function candidateNewsTypes(logs: readonly PlayerLogEntry[]): DailyNewsType[] {
    const types: DailyNewsType[] = [];
    for (const log of logs) {
        for (const type of NEWS_TRIGGER_TABLE[log.type] ?? []) {
            if (!types.includes(type)) types.push(type);
        }
    }
    return types;
}

export function buildNarrative(
    type: DailyNewsType,
    general: DailyNewsGeneral,
    others: readonly DailyNewsGeneral[],
    lostResource: string,
    random: RandomSource,
    revengePct?: number,
): NarrativeSlot {
    const name = general.name;
    const emotion = DAILY_NEWS_EMOTION[type];
    switch (type) {
        case 'REVENGE': {
            const pct = revengePct ?? rollRevengePct(random);
            return keyedNarrative(name, emotion, 'REVENGE', [lostResource], [String(pct), lostResource]);
        }
        case 'AUTO_TASK':
            return keyedNarrative(name, emotion, 'AUTO_TASK', [pick(AUTO_TASK_NAMES, random)], []);
        case 'OFFLINE_SOCIAL': {
            const other = others.length > 0 ? pick(others, random).name : '無名小將';
            return keyedNarrative(name, emotion, 'OFFLINE_SOCIAL', [OFFLINE_SOCIAL_OTHER_PLAYER, other], []);
        }
        case 'TRAINING': {
            const stat = pick(TRAINING_STATS, random);
            const value = intBetween(TRAINING_VALUE.min, TRAINING_VALUE.max, random);
            return keyedNarrative(name, emotion, 'TRAINING', [], [stat, String(value)]);
        }
        case 'GOSSIP': {
            const other = others.length > 0 ? pick(others, random).name : '營中眾將';
            return keyedNarrative(name, emotion, 'GOSSIP', [other], []);
        }
        case 'SHOPPING':
            return { character: name, emotion, action: '去市場淘寶', result: `帶回了${pick(shoppingItemsFor(general), random)}。` };
        case 'COMFORT':
        default:
            return { character: name, emotion, action: '主動來營帳探望主公', result: '勝敗乃兵家常事，明日再戰。' };
    }
}

/** 句型池的插槽句：依模板與類型組參數，文字與查表 key 都帶上（PROG-11223） */
function buildPoolNarrative(
    template: NewsTemplate,
    type: DailyNewsType,
    general: DailyNewsGeneral,
    others: readonly DailyNewsGeneral[],
    lostResource: string,
    random: RandomSource,
    revengePct?: number,
): NarrativeSlot & { templateId: string } {
    let actionArgs: string[] = [];
    let resultArgs: string[] = [];
    switch (type) {
        case 'REVENGE':
            actionArgs = [lostResource];
            resultArgs = [String(revengePct ?? rollRevengePct(random)), lostResource];
            break;
        case 'AUTO_TASK':
            actionArgs = [pick(AUTO_TASK_NAMES, random)];
            break;
        case 'OFFLINE_SOCIAL':
            actionArgs = [OFFLINE_SOCIAL_OTHER_PLAYER, others.length > 0 ? pick(others, random).name : '無名小將'];
            break;
        case 'TRAINING': {
            const stat = pick(TRAINING_STATS, random);
            resultArgs = [stat, String(intBetween(TRAINING_VALUE.min, TRAINING_VALUE.max, random))];
            break;
        }
        case 'GOSSIP':
            actionArgs = [others.length > 0 ? pick(others, random).name : '營中眾將'];
            break;
        case 'SHOPPING':
            resultArgs = [pick(shoppingItemsFor(general), random)];
            break;
        default:
            break;
    }
    return {
        character: general.name,
        emotion: DAILY_NEWS_EMOTION[type],
        action: fillTemplate(newsTemplateText(template.id, 'ACTION'), actionArgs),
        result: fillTemplate(newsTemplateText(template.id, 'RESULT'), resultArgs),
        templateId: template.id,
        actionKey: newsTemplateKey(template.id, 'ACTION'),
        actionArgs,
        resultKey: newsTemplateKey(template.id, 'RESULT'),
        resultArgs,
    };
}

/** 句型池選項（PROG-11223）：沒給 pool 時走舊句型（測試與舊呼叫端不變） */
export interface DailyNewsOptions {
    pool?: readonly NewsTemplate[];
    season?: NewsSeason;
    /** 最近用過的模板 id（跨日），抽時避開 */
    recentIds?: readonly string[];
}

/**
 * 產生本次登入的日報（1~3 條，不超過候選類型數；名冊為空則回傳空陣列）。
 */
export function generateDailyNews(
    logs: readonly PlayerLogEntry[],
    generals: readonly DailyNewsGeneral[],
    now: number,
    random: RandomSource = Math.random,
    options: DailyNewsOptions = {},
): DailyNewsItem[] {
    if (generals.length === 0) return [];
    const recent = recentLogs(logs, now);
    const typePool = candidateNewsTypes(recent);
    const lostResource = recent.find((log) => log.resource)?.resource ?? DEFAULT_LOST_RESOURCE;
    const count = Math.min(typePool.length, intBetween(DAILY_NEWS_COUNT.min, DAILY_NEWS_COUNT.max, random));
    const templates = options.pool;
    const ctx = templates ? { season: options.season ?? 'spring', conditions: newsConditionsOf(recent, generals.length) } : null;
    const recentIds = [...(options.recentIds ?? [])];
    const news: DailyNewsItem[] = [];
    for (let i = 0; i < count; i++) {
        const type = typePool.splice(Math.min(typePool.length - 1, Math.floor(random() * typePool.length)), 1)[0];
        const general = pick(generals, random);
        const others = generals.filter((g) => g !== general);
        // 復仇的百分比在這裡擲一次，文字與取回共用（RET-05）；只有復仇條目會多消耗一次亂數，其他條目不變
        const pct = type === 'REVENGE' ? rollRevengePct(random) : undefined;
        const allowed = general.adult === true ? templates : templates?.filter((t) => !isBrewTemplate(t));
        const template = allowed && ctx ? pickNewsTemplate(allowed, type, ctx, random, recentIds) : null;
        let item: DailyNewsItem;
        if (template) {
            item = { type, ...buildPoolNarrative(template, type, general, isBrewTemplate(template) ? others.filter((g) => g.adult === true) : others, lostResource, random, pct) };
            recentIds.push(template.id);
        } else {
            item = { type, ...buildNarrative(type, general, others, lostResource, random, pct) };
        }
        news.push(pct === undefined ? item : { ...item, pct });
    }
    return news;
}

// ── 接線用狀態（PROG-2-1170）──────────────────────────────

/** 行為紀錄最多保留筆數（暫定） */
export const PLAYER_LOG_LIMIT = 50;

const PLAYER_LOG_TYPES = Object.keys(NEWS_TRIGGER_TABLE) as PlayerLogType[];
const DAILY_NEWS_TYPES: readonly DailyNewsType[] = Object.keys(DAILY_NEWS_EMOTION) as DailyNewsType[];

export interface StoredDailyNewsItem extends DailyNewsItem {
    read: boolean;
}

export interface DailyNewsState {
    /** 上次生成的日曆日（YYYY-MM-DD，UTC+8，與連續登入同一切日）；從未生成為 null */
    lastGeneratedDay: string | null;
    /** 最近一次登入的時間（ms）；行為紀錄以此為時間戳，存讀檔與重播都確定（不用牆鐘）；從未登入為 null */
    lastLoginMs: number | null;
    news: StoredDailyNewsItem[];
    /** 最近用過的句型模板 id（跨日，最多 NEWS_RECENT_LIMIT 筆；PROG-11223）；舊存檔沒有此欄 */
    recentTemplateIds?: string[];
    /** 天下大勢段（DailyWorldNews）：本季事件與輪轉游標；舊存檔沒有此欄 */
    worldNews?: WorldNewsState;
    /** 本季主公行為計數（DailyLordNews）；換季由 bumpSeasonDeed 重算 */
    seasonDeeds?: SeasonDeeds;
}

export const EMPTY_DAILY_NEWS: Readonly<DailyNewsState> = { lastGeneratedDay: null, lastLoginMs: null, news: [] };

/** 加一筆紀錄，丟掉超過 24h 的舊紀錄，最多留 PLAYER_LOG_LIMIT 筆 */
export function appendPlayerLog(logs: readonly PlayerLogEntry[], entry: PlayerLogEntry): PlayerLogEntry[] {
    const kept = [...logs, { ...entry }].filter((log) => entry.at - log.at <= DAILY_NEWS_LOG_WINDOW_MS);
    return kept.slice(-PLAYER_LOG_LIMIT);
}

/**
 * 記錄登入時間；當天第一次登入才生成日報（同日或名冊為空時日報不變）。
 * 行為紀錄的時間戳是「上次登入時間」：上次登入超過 24h，紀錄自然被濾掉，視為 IDLE_LONG。
 * locale 為生成當天日報的語系（主公小事、天下大勢段依此取四語系）；預設 zh-TW。
 */
export function refreshDailyNews(
    state: Readonly<DailyNewsState>,
    logs: readonly PlayerLogEntry[],
    generals: readonly DailyNewsGeneral[],
    nowMs: number,
    random: RandomSource = Math.random,
    locale: string = 'zh-TW',
): DailyNewsState {
    const day = loginDayOf(nowMs);
    const recent = [...(state.recentTemplateIds ?? [])];
    if (state.lastGeneratedDay === day || generals.length === 0) {
        return {
            lastGeneratedDay: state.lastGeneratedDay, lastLoginMs: nowMs, news: state.news.map((n) => ({ ...n })), recentTemplateIds: recent,
            ...(state.worldNews ? { worldNews: state.worldNews } : {}),
            ...(state.seasonDeeds ? { seasonDeeds: state.seasonDeeds } : {}),
        };
    }
    const items = generateDailyNews(logs, generals, nowMs, random, { pool: NEWS_POOL, season: newsSeasonOf(day), recentIds: recent });
    // 天下大勢段（DailyWorldNews）：不耗亂數，接在個人日報之後
    const world = takeWorldNewsForDay(state.worldNews, locale);
    // 市井傳聞（DailyRumorNews）：每天 1 則，由日期雜湊決定，同樣不耗亂數
    const news = [...items, ...world.items, ...dailyRumorNews(day), ...dailyLordNews(state.seasonDeeds, undefined, toLordNewsLocale(locale))].map((item) => ({ ...item, read: false }));
    const recentTemplateIds = [...recent, ...items.flatMap((item) => (item.templateId ? [item.templateId] : []))].slice(-NEWS_RECENT_LIMIT);
    return {
        lastGeneratedDay: day, lastLoginMs: nowMs, news, recentTemplateIds,
        ...(world.next ? { worldNews: world.next } : {}),
        ...(state.seasonDeeds ? { seasonDeeds: state.seasonDeeds } : {}),
    };
}

/** 大廳 toast 用的日報文字（PROG-2-1173）：有未讀才回傳 [頭條, 每條「{角色}：{行為}，{結果}」（情緒改畫表情，見 NewsEmotionFace）] */
export function dailyNewsToastLines(state: Readonly<DailyNewsState>, date: Date): string[] {
    const unread = state.news.filter((n) => !n.read);
    if (unread.length === 0) return [];
    return [dailyNewsTitle(date), ...unread.map((n) => newsLineText(n.character, n.action, n.result))];
}

/** indices：只標 news 裡這幾則（畫面上真的看到的）；省略＝全部 */
export function markDailyNewsRead(state: Readonly<DailyNewsState>, indices?: readonly number[]): DailyNewsState {
    return {
        lastGeneratedDay: state.lastGeneratedDay, lastLoginMs: state.lastLoginMs, news: state.news.map((n, i) => ({ ...n, read: indices && !indices.includes(i) ? n.read : true })),
        ...(state.recentTemplateIds ? { recentTemplateIds: [...state.recentTemplateIds] } : {}),
        ...(state.worldNews ? { worldNews: state.worldNews } : {}),
        ...(state.seasonDeeds ? { seasonDeeds: state.seasonDeeds } : {}),
    };
}

export function normalizePlayerLogs(raw: unknown): PlayerLogEntry[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item): PlayerLogEntry[] => {
        if (!item || typeof item !== 'object') return [];
        const { type, at, resource, amount } = item as Partial<PlayerLogEntry>;
        if (!PLAYER_LOG_TYPES.includes(type as PlayerLogType) || typeof at !== 'number' || !Number.isFinite(at)) return [];
        const entry: PlayerLogEntry = { type: type as PlayerLogType, at };
        if (typeof resource === 'string' && resource) entry.resource = resource;
        if (typeof amount === 'number' && Number.isInteger(amount) && amount > 0) entry.amount = amount;
        return [entry];
    }).slice(-PLAYER_LOG_LIMIT);
}

export function normalizeDailyNewsState(raw: unknown): DailyNewsState {
    if (!raw || typeof raw !== 'object') return { lastGeneratedDay: null, lastLoginMs: null, news: [] };
    const { lastGeneratedDay, lastLoginMs, news, recentTemplateIds, worldNews, seasonDeeds } = raw as Partial<DailyNewsState>;
    const world = normalizeWorldNewsState(worldNews);
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
    return {
        lastGeneratedDay: typeof lastGeneratedDay === 'string' && lastGeneratedDay ? lastGeneratedDay : null,
        lastLoginMs: typeof lastLoginMs === 'number' && Number.isFinite(lastLoginMs) ? lastLoginMs : null,
        ...(strs(recentTemplateIds) ? { recentTemplateIds: recentTemplateIds.slice(-NEWS_RECENT_LIMIT) } : {}),
        ...(world ? { worldNews: world } : {}),
        ...(normalizeSeasonDeeds(seasonDeeds) ? { seasonDeeds: normalizeSeasonDeeds(seasonDeeds) } : {}),
        news: Array.isArray(news)
            ? news.flatMap((n): StoredDailyNewsItem[] => (n && DAILY_NEWS_TYPES.includes(n.type)
                ? [{
                    type: n.type, character: str(n.character), emotion: str(n.emotion), action: str(n.action), result: str(n.result),
                    ...(typeof n.templateId === 'string' && n.templateId ? { templateId: n.templateId } : {}),
                    ...(typeof n.actionKey === 'string' && n.actionKey ? { actionKey: n.actionKey, ...(strs(n.actionArgs) ? { actionArgs: [...n.actionArgs] } : {}) } : {}),
                    ...(typeof n.resultKey === 'string' && n.resultKey ? { resultKey: n.resultKey, ...(strs(n.resultArgs) ? { resultArgs: [...n.resultArgs] } : {}) } : {}),
                    ...normalizeRevengePct(n.pct),
                    read: n.read === true,
                }]
                : []))
            : [],
    };
}
