/**
 * DailyWorldNews — 三國日報的天下大勢段（純邏輯，不依賴 cc）
 *
 * 天下大勢每季結束會發一份季報（3～6 件事件）。日報在該季內每次登入切日，輪流報 1～2 則：
 * 和主公有關的事件排前面，之後依序循環；不耗亂數，同一份存檔結果一致。
 * 文字取事件的白話標題（headlineKey 對應的 zh-TW 原文，已在引擎端填好名字）；刺殺與陣亡只寫白話標題，不寫血腥描述。
 * 只讀事件，不改天下大勢引擎。
 *
 * Unity 對照：像每季存一份公告清單，登入時照輪次讀出幾則貼到報紙上。
 */
import type { DailyNewsItem } from './DailyNewsEngine';
import type { SeasonWorldReport, WorldStageEvent } from './WorldStageTypes';

/** 日報用的天下事件來源（季報事件的精簡欄位，存檔用） */
export interface WorldNewsSource {
    readonly id: string;
    readonly group: string;
    readonly headlineKey: string;
    readonly message: string;
    readonly involvesPlayer: boolean;
}

/** 日報的天下大勢段狀態：本季來源清單與輪轉游標（下一次從第幾件開始） */
export interface WorldNewsState {
    readonly season: number;
    readonly cursor: number;
    readonly events: readonly WorldNewsSource[];
}

/** 每個登入日最多報幾則（事件不足時少報） */
export const WORLD_NEWS_PER_DAY = 2;
export const WORLD_NEWS_CHARACTER = '天下';
export const WORLD_NEWS_EMOTION = '見聞';
const WORLD_NEWS_PLAYER_RESULT = '這件事和主公有關，記得留意。';
const WORLD_NEWS_RESULT_BY_GROUP: Readonly<Record<string, string>> = {
    diplomacy: '天下的交情又換了一番。',
    military: '戰火又往外延燒了一點。',
    intrigue: '暗地裡的較量，不會寫在明面上。',
    world: '市井間又多了一段閒話。',
};
const WORLD_NEWS_DEFAULT_RESULT = '天下風向又變了。';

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
    }));
    return [...sources.filter((s) => s.involvesPlayer), ...sources.filter((s) => !s.involvesPlayer)];
}

/** 季報發出時呼叫：換成本季的來源清單，游標從頭開始 */
export function storeSeasonWorldNews(report: SeasonWorldReport): WorldNewsState {
    return { season: report.season, cursor: 0, events: worldNewsSourcesOf(report) };
}

function worldNewsItem(source: WorldNewsSource): DailyNewsItem {
    return {
        type: 'WORLD',
        character: WORLD_NEWS_CHARACTER,
        emotion: WORLD_NEWS_EMOTION,
        action: source.message,
        result: source.involvesPlayer ? WORLD_NEWS_PLAYER_RESULT : (WORLD_NEWS_RESULT_BY_GROUP[source.group] ?? WORLD_NEWS_DEFAULT_RESULT),
    };
}

/**
 * 取出今天的天下大勢日報（1～2 則）並推進游標。沒有來源時不出，游標不動。
 * 每天的起點接著前一天，所以 3 件事件會在連續 3 天內全部報過一輪。
 */
export function takeWorldNewsForDay(state: WorldNewsState | undefined): { items: DailyNewsItem[]; next: WorldNewsState | undefined } {
    if (!state || state.events.length === 0) return { items: [], next: state };
    const count = state.events.length;
    const perDay = Math.min(WORLD_NEWS_PER_DAY, count);
    const start = state.cursor % count;
    const items: DailyNewsItem[] = [];
    for (let i = 0; i < perDay; i++) {
        items.push(worldNewsItem(state.events[(start + i) % count]));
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
        const { id, group, headlineKey, message, involvesPlayer } = e as Partial<WorldNewsSource>;
        if (typeof id !== 'string' || typeof group !== 'string' || typeof headlineKey !== 'string' || typeof message !== 'string' || typeof involvesPlayer !== 'boolean') return [];
        return [{ id, group, headlineKey, message, involvesPlayer }];
    });
    return { season, cursor: cursor % Math.max(1, sources.length), events: sources };
}
