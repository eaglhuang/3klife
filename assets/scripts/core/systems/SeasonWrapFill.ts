// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md §2～§3
/**
 * SeasonWrapFill — 各系統本季結果交件進換季清單（純邏輯，不依賴 cc）。
 * 缺了就不交；金額只記已入帳的量，這裡不動任何資源。
 */
import { SeasonWrapCollector, type SeasonWrapEntry, type SeasonWrapRow, type SeasonWrapSink } from './SeasonWrap';

/** 文字鍵與繁中保底 */
export const SEASON_WRAP_TEXT: Readonly<Record<string, string>> = {
    'ui.season_wrap.title': '{0}・本季結算',
    'ui.season_wrap.accept': '收下',
    'ui.season_wrap.line': '{0}',
    'ui.season_wrap.pair': '{0}：{1}',
    'ui.season_wrap.section.money': '入帳',
    'ui.season_wrap.section.highlight': '亮點',
    'ui.season_wrap.section.annual': '年度',
    'ui.season_wrap.section.battle': '戰報與政務',
    'ui.season_wrap.section.people': '人事',
    'ui.season_wrap.section.world': '天下',
    'ui.season_wrap.section.pending': '待決',
    'ui.season_wrap.res.gold': '黃金 +{0}',
    'ui.season_wrap.res.silver': '銀兩 +{0}',
    'ui.season_wrap.res.grain': '糧草 +{0}',
    'ui.season_wrap.res.troops': '兵力 +{0}',
    'ui.season_wrap.res.gems': '寶玉 +{0}',
    'ui.season_wrap.income': '季收入',
    'ui.season_wrap.mission': '大廳任務：成 {0}、敗 {1}',
    'ui.season_wrap.domestic': '內政成果',
    'ui.season_wrap.arrears': '欠薪提醒',
    'ui.season_wrap.sheet': '人口與民心',
    'ui.season_wrap.news': '季末小報',
    'ui.season_wrap.chronicle': '三國季報已收進信箱',
    'ui.season_wrap.annual': '年度總結：離世 {0}、可退隱 {1}、未婚 {2}',
    'ui.season_wrap.red_face': '紅顏來訪',
    'ui.season_wrap.go': '去看看',
};

export interface SeasonWrapMissionCard {
    readonly missionId: string;
    readonly generalId: string;
    readonly generalName: string;
    readonly title: string;
    readonly gains: { readonly gold: number; readonly grain: number; readonly silver: number };
}

/** 一季結算完手上已有的資料；每一項都可缺 */
export interface SeasonWrapSettle {
    readonly season: number;
    readonly year: number;
    readonly yearChanged: boolean;
    readonly income?: { readonly gold: number; readonly grain: number; readonly troops: number } | null;
    readonly hall?: { readonly succeeded: number; readonly settled: number; readonly cards: readonly SeasonWrapMissionCard[] } | null;
    readonly domestic?: readonly { readonly label: string; readonly resourceLabel: string; readonly amount: number }[];
    /** 以下三項是現有戰報、小報已組好的句子 */
    readonly arrears?: readonly string[];
    readonly sheet?: readonly string[];
    readonly headlines?: readonly string[];
    readonly chronicle?: boolean;
    readonly annual?: { readonly deaths: number; readonly retirementCandidates: number; readonly unwedNames?: readonly string[] } | null;
    readonly redFacePending?: boolean;
}

const line = (text: string): SeasonWrapRow => ({ labelKey: 'ui.season_wrap.line', labelArgs: [text] });
const positive = (values: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(values).filter(([, v]) => v > 0));

export function seasonWrapEntries(settle: SeasonWrapSettle): SeasonWrapEntry[] {
    const out: SeasonWrapEntry[] = [];
    const income = settle.income ? positive({ gold: settle.income.gold, grain: settle.income.grain, troops: settle.income.troops }) : {};
    if (Object.keys(income).length) {
        out.push({ key: 'season', source: 'income', section: 'money', order: 0, titleKey: 'ui.season_wrap.income', money: income });
    }
    const hall = settle.hall;
    if (hall && hall.settled > 0) {
        const sum = (pick: (c: SeasonWrapMissionCard) => number): number => hall.cards.reduce((t, c) => t + Math.max(0, pick(c)), 0);
        out.push({
            key: 'hall', source: 'mission', section: 'money', order: 1,
            titleKey: 'ui.season_wrap.mission', args: [String(hall.succeeded), String(hall.settled - hall.succeeded)],
            money: positive({ gold: sum((c) => c.gains.gold), grain: sum((c) => c.gains.grain), silver: sum((c) => c.gains.silver) }),
            rows: hall.cards.map((c) => ({ labelKey: 'ui.season_wrap.pair', labelArgs: [c.generalName, c.title] })),
        });
    }
    if (settle.domestic?.length) {
        out.push({
            key: 'domestic', source: 'domestic', section: 'battle', order: 0, titleKey: 'ui.season_wrap.domestic',
            rows: settle.domestic.map((c) => line(`${c.label}：${c.resourceLabel} +${c.amount}`)),
        });
    }
    const sentences = (key: string, source: SeasonWrapEntry['source'], section: SeasonWrapEntry['section'], order: number, titleKey: string, list?: readonly string[]): void => {
        const rows = (list ?? []).filter((s) => s.trim().length > 0).map(line);
        if (rows.length) out.push({ key, source, section, order, titleKey, rows });
    };
    // 欠薪排人事最前
    sentences('arrears', 'salary', 'people', 0, 'ui.season_wrap.arrears', settle.arrears);
    sentences('sheet', 'population', 'people', 1, 'ui.season_wrap.sheet', settle.sheet);
    sentences('news', 'news', 'world', 0, 'ui.season_wrap.news', settle.headlines);
    if (settle.chronicle) out.push({ key: 'chronicle', source: 'chronicle', section: 'world', order: 1, titleKey: 'ui.season_wrap.chronicle' });
    const annual = settle.annual;
    if (annual) {
        const unwed = annual.unwedNames ?? [];
        out.push({
            key: 'year', source: 'yearReport', section: 'annual', order: 0, titleKey: 'ui.season_wrap.annual',
            args: [String(annual.deaths), String(annual.retirementCandidates), String(unwed.length)],
            rows: unwed.map(line),
        });
    }
    if (settle.redFacePending) out.push({ key: 'redFace', source: 'decision', section: 'pending', order: 0, titleKey: 'ui.season_wrap.red_face', decision: 'redFace' });
    return out;
}

/** 交一季；呼叫端在全部季數交完後呼叫 sink.ready() */
export function fillSeasonWrap(sink: SeasonWrapSink, settle: SeasonWrapSettle): void {
    sink.begin({ season: settle.season, year: settle.year, yearChanged: settle.yearChanged });
    for (const entry of seasonWrapEntries(settle)) sink.add(entry);
}

/** 清單掛在 session 上（只在記憶體）；換存檔物件自然是新的一份 */
const collectors = new WeakMap<object, SeasonWrapCollector>();
export function seasonWrapOf(session: object): SeasonWrapCollector {
    let found = collectors.get(session);
    if (!found) collectors.set(session, found = new SeasonWrapCollector());
    return found;
}
