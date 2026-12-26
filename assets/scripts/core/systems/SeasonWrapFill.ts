// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md §2～§3
/**
 * SeasonWrapFill — 各系統本季結果交件進換季清單（純邏輯，不依賴 cc）。
 * 缺了就不交；金額只記已入帳的量，這裡不動任何資源。
 */
import { SeasonWrapCollector, totalSeasonWrapMoney, type SeasonWrapEntry, type SeasonWrapItem, type SeasonWrapRow, type SeasonWrapSink } from './SeasonWrap';

/** 文字鍵與繁中保底 */
export const SEASON_WRAP_TEXT: Readonly<Record<string, string>> = {
    'ui.season_wrap.title': '{0}',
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
    'ui.season_wrap.recruit': '{0} 加入麾下',
    'ui.season_wrap.promotion': '官階晉升：{0}',
    'ui.season_wrap.annual.deaths': '武將離世',
    'ui.season_wrap.annual.retire': '可退隱',
    'ui.season_wrap.annual.unwed': '未婚',
    'ui.season_wrap.annual.defense.victory': '年終守城：勝',
    'ui.season_wrap.annual.defense.defeat': '年終守城：敗',
    'ui.season_wrap.annual.defense.rout': '年終守城：大敗',
    'ui.season_wrap.annual.defense.draw': '年終守城：平手',
    'ui.season_wrap.annual.morale': '守城民心',
    'ui.season_wrap.annual.population': '守城人口',
    'ui.season_wrap.group.battle': '戰事　{0} 件',
    'ui.season_wrap.group.people': '人事　{0} 件',
    'ui.season_wrap.group.world': '天下　{0} 件',
    'ui.season_wrap.pending': '收下後還有 {0} 件事要決定',
    'ui.season_wrap.money.gold': '金',
    'ui.season_wrap.money.silver': '銀',
    'ui.season_wrap.money.grain': '糧',
    'ui.season_wrap.money.troops': '兵',
    'ui.season_wrap.money.gems': '靈玉',
};

export interface SeasonWrapMissionCard {
    readonly missionId: string;
    readonly generalId: string;
    readonly generalName: string;
    readonly title: string;
    readonly gains: { readonly gold: number; readonly grain: number; readonly silver: number };
}

export type SeasonWrapSentence = string | (() => string);

/** 一季結算完手上已有的資料；每一項都可缺 */
export interface SeasonWrapSettle {
    readonly season: number;
    readonly year: number;
    readonly yearChanged: boolean;
    readonly income?: { readonly gold: number; readonly grain: number; readonly troops: number } | null;
    readonly hall?: { readonly succeeded: number; readonly settled: number; readonly cards: readonly SeasonWrapMissionCard[] } | null;
    readonly domestic?: readonly { readonly label: string; readonly resourceLabel: string; readonly amount: number }[];
    /** 以下三項是現有戰報、小報的句子；給組句函式的話，換語言時會重組 */
    readonly arrears?: readonly SeasonWrapSentence[];
    readonly sheet?: readonly SeasonWrapSentence[];
    readonly headlines?: readonly SeasonWrapSentence[];
    readonly chronicle?: boolean;
    readonly annual?: {
        readonly deaths: number;
        readonly retirementCandidates: number;
        readonly unwedNames?: readonly string[];
        readonly defense?: { readonly outcome: 'victory' | 'defeat' | 'rout' | 'draw'; readonly moraleDelta: number; readonly populationLost: number };
    } | null;
    /** 亮點：新武將、晉升（有頭像就帶 generalId） */
    readonly highlights?: readonly { readonly kind: 'recruit' | 'promotion'; readonly generalId?: string; readonly name: string }[];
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
            key: 'hall', source: 'mission', section: 'battle', order: 1,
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
    const sentences = (key: string, source: SeasonWrapEntry['source'], section: SeasonWrapEntry['section'], order: number, titleKey: string, list?: readonly SeasonWrapSentence[]): void => {
        const rows = (list ?? []).map((s): SeasonWrapRow => (typeof s === 'string' ? line(s) : { ...line(s()), compose: s }))
            .filter((r) => (r.labelArgs?.[0] ?? '').trim().length > 0);
        if (rows.length) out.push({ key, source, section, order, titleKey, rows });
    };
    // 欠薪排人事最前
    sentences('arrears', 'salary', 'people', 0, 'ui.season_wrap.arrears', settle.arrears);
    sentences('sheet', 'population', 'people', 1, 'ui.season_wrap.sheet', settle.sheet);
    sentences('news', 'news', 'world', 0, 'ui.season_wrap.news', settle.headlines);
    if (settle.chronicle) out.push({ key: 'chronicle', source: 'chronicle', section: 'world', order: 1, titleKey: 'ui.season_wrap.chronicle' });
    (settle.highlights ?? []).forEach((h, i) => out.push({
        key: `${h.kind}-${h.generalId ?? i}`, source: h.kind === 'promotion' ? 'officer' : 'news', section: 'highlight', order: h.kind === 'promotion' ? 0 : 1,
        titleKey: `ui.season_wrap.${h.kind}`, args: [h.name], generalId: h.generalId,
    }));
    const annual = settle.annual;
    if (annual) {
        // 年度每項一列，右端寫 ±數字；是 0 的不列
        const row = (key: string, labelKey: string, value: number): void => {
            if (value !== 0) out.push({ key, source: 'yearReport', section: 'annual', order: out.length, titleKey: labelKey, args: [value > 0 ? `+${value}` : String(value)] });
        };
        const defense = annual.defense;
        if (defense) {
            out.push({ key: 'defense', source: 'yearReport', section: 'annual', order: out.length, titleKey: `ui.season_wrap.annual.defense.${defense.outcome}` });
            row('morale', 'ui.season_wrap.annual.morale', defense.moraleDelta);
            row('population', 'ui.season_wrap.annual.population', -defense.populationLost);
        }
        row('deaths', 'ui.season_wrap.annual.deaths', -annual.deaths);
        row('retire', 'ui.season_wrap.annual.retire', annual.retirementCandidates);
        row('unwed', 'ui.season_wrap.annual.unwed', (annual.unwedNames ?? []).length);
    }
    return out;
}

/** 交一季；呼叫端在全部季數交完後呼叫 sink.ready() */
export function fillSeasonWrap(sink: SeasonWrapSink, settle: SeasonWrapSettle): void {
    sink.begin({ season: settle.season, year: settle.year, yearChanged: settle.yearChanged });
    for (const entry of seasonWrapEntries(settle)) sink.add(entry);
}

/** 寄信箱的本季摘要：只放別處沒有收進信箱的（小報、戰報、季報各自已收）；每行＝[文字鍵, ...參數] */
export function seasonWrapSummaryLines(settle: SeasonWrapSettle): string[][] {
    const kept = seasonWrapEntries(settle).filter((e) => e.source !== 'news' && e.source !== 'population' && e.source !== 'chronicle'
        || e.section === 'highlight');
    const money = totalSeasonWrapMoney(kept as SeasonWrapItem[]) as Record<string, number>;
    const out = Object.keys(money).map((name) => [`ui.season_wrap.res.${name}`, String(money[name])]);
    for (const entry of kept) {
        if (entry.source === 'salary') { out.push([entry.titleKey!]); continue; }
        if (entry.key === 'domestic') { out.push(...(entry.rows ?? []).map((r) => [r.labelKey, ...(r.labelArgs ?? [])])); continue; }
        if (entry.source !== 'income') out.push([entry.titleKey!, ...(entry.args ?? [])]);
    }
    return out;
}

/** 清單掛在 session 上（只在記憶體）；換存檔物件自然是新的一份 */
const collectors = new WeakMap<object, SeasonWrapCollector>();
export function seasonWrapOf(session: object): SeasonWrapCollector {
    let found = collectors.get(session);
    if (!found) collectors.set(session, found = new SeasonWrapCollector());
    return found;
}
