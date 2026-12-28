/**
 * DailyWorldNews — 三國日報的天下大勢段（純邏輯，不依賴 cc）
 *
 * 天下大勢每季結束會發一份季報（3～6 件事件）。日報在該季內每次登入切日，輪流報 1～2 則：
 * 和主公有關的事件排前面，之後依序循環；不耗亂數，同一份存檔結果一致。
 * 標題依登入時的語系，從 world-event-strings.json 取四語系句子，再填入事件的佔位值（{actor}、{name}）；
 * 該語系沒有或舊存檔缺佔位值時，退回季報原文（zh-TW）。署名與結果句取 daily-world-news.json。
 * 刺殺與陣亡只寫白話標題，不寫血腥描述。只讀事件，不改天下大勢引擎。
 *
 * Unity 對照：像每季存一份公告清單，登入時照輪次讀出幾則貼到報紙上，報紙用當地語言印。
 */
import type { DailyNewsItem } from './DailyNewsEngine';
import type { SeasonWorldReport, WorldStageEvent } from './WorldStageTypes';
import { worldEventText } from './WorldStageDirector';
import textData from '../../../resources/data/daily-world-news.json';

/** 日報用的天下事件來源（季報事件的精簡欄位，存檔用） */
export interface WorldNewsSource {
    readonly id: string;
    readonly group: string;
    readonly headlineKey: string;
    /** 季報發出時的 zh-TW 標題原文；四語系缺項時退回用 */
    readonly message: string;
    readonly involvesPlayer: boolean;
    /** 標題佔位值（{actor}、{name}）；舊存檔沒有此欄 */
    readonly headlineVars?: Readonly<Record<string, string>>;
}

/** 日報的天下大勢段狀態：本季來源清單與輪轉游標（下一次從第幾件開始） */
export interface WorldNewsState {
    readonly season: number;
    readonly cursor: number;
    readonly events: readonly WorldNewsSource[];
}

type LocaleText = Readonly<Record<string, string>>;

interface WorldNewsText {
    readonly character: LocaleText;
    readonly emotion: LocaleText;
    readonly result: Readonly<Record<string, LocaleText>>;
}

const TEXT = textData as WorldNewsText;

/** 每個登入日最多報幾則（事件不足時少報） */
export const WORLD_NEWS_PER_DAY = 2;

function pickText(text: LocaleText | undefined, locale: string): string {
    return text?.[locale] ?? text?.['zh-TW'] ?? '';
}

function isPlayerRelated(event: WorldStageEvent): boolean {
    return event.involvesPlayer === true || event.targetNationId === 'player';
}

/** 季報轉日報來源：和主公有關的排前面，其餘保持季報原順序 */
export function worldNewsSourcesOf(report: SeasonWorldReport): WorldNewsSource[] {
    const sources = report.events.map((event): WorldNewsSource => ({
        id: event.id ?? `${event.season}-${event.seq}`,
        group: event.group,
        headlineKey: event.headlineKey ?? '',
        message: event.message,
        involvesPlayer: isPlayerRelated(event),
        ...(event.headlineVars ? { headlineVars: { ...event.headlineVars } } : {}),
    }));
    return [...sources.filter((s) => s.involvesPlayer), ...sources.filter((s) => !s.involvesPlayer)];
}

/** 季報發出時呼叫：換成本季的來源清單，游標從頭開始 */
export function storeSeasonWorldNews(report: SeasonWorldReport): WorldNewsState {
    return { season: report.season, cursor: 0, events: worldNewsSourcesOf(report) };
}

/**
 * 標題的四語系版本：查不到譯文、或佔位值缺漏時，退回季報原文（zh-TW）。
 */
export function headlineOf(source: WorldNewsSource, locale: string): string {
    if (!source.headlineKey) return source.message;
    const template = worldEventText(source.headlineKey, locale);
    if (template === source.headlineKey) return source.message;
    const vars = source.headlineVars ?? {};
    const filled = template.replace(/\{(\w+)\}/g, (whole, key: string) => vars[key] ?? whole);
    return /\{\w+\}/.test(filled) ? source.message : filled;
}

function resultKeyOf(source: WorldNewsSource): string {
    if (source.involvesPlayer) return 'player';
    return TEXT.result[source.group] ? source.group : 'default';
}

function worldNewsItem(source: WorldNewsSource, locale: string): DailyNewsItem {
    return {
        type: 'WORLD',
        character: pickText(TEXT.character, locale),
        emotion: pickText(TEXT.emotion, locale),
        action: headlineOf(source, locale),
        result: pickText(TEXT.result[resultKeyOf(source)], locale),
    };
}

/**
 * 取出今天的天下大勢日報（1～2 則）並推進游標。沒有來源時不出，游標不動。
 * 每天的起點接著前一天，所以 3 件事件會在連續 3 天內全部報過一輪。locale 預設 zh-TW。
 */
export function takeWorldNewsForDay(state: WorldNewsState | undefined, locale: string = 'zh-TW'): { items: DailyNewsItem[]; next: WorldNewsState | undefined } {
    if (!state || state.events.length === 0) return { items: [], next: state };
    const count = state.events.length;
    const perDay = Math.min(WORLD_NEWS_PER_DAY, count);
    const start = state.cursor % count;
    const items: DailyNewsItem[] = [];
    for (let i = 0; i < perDay; i++) {
        items.push(worldNewsItem(state.events[(start + i) % count], locale));
    }
    return { items, next: { ...state, cursor: (start + perDay) % count } };
}

/** 讀檔用：欄位不合格的整段丟掉，回傳 undefined（舊存檔沒有此欄也是 undefined） */
export function normalizeWorldNewsState(raw: unknown): WorldNewsState | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const { season, cursor, events } = raw as Partial<WorldNewsState>;
    if (typeof season !== 'number' || !Number.isInteger(season) || typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0) return undefined;
    if (!Array.isArray(events)) return undefined;
    const sources = events.flatMap((e): WorldNewsSource[] => {
        if (!e || typeof e !== 'object') return [];
        const { id, group, headlineKey, message, involvesPlayer, headlineVars } = e as Partial<WorldNewsSource>;
        if (typeof id !== 'string' || typeof group !== 'string' || typeof headlineKey !== 'string' || typeof message !== 'string' || typeof involvesPlayer !== 'boolean') return [];
        const vars = normalizeVars(headlineVars);
        return [{ id, group, headlineKey, message, involvesPlayer, ...(vars ? { headlineVars: vars } : {}) }];
    });
    return { season, cursor: cursor % Math.max(1, sources.length), events: sources };
}

/** 佔位值：只收字串值的物件，其餘視為沒有 */
function normalizeVars(raw: unknown): Readonly<Record<string, string>> | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === 'string') out[key] = value;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}
