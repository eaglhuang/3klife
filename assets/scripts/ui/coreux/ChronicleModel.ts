// @spec-source → 三國季報兩頁（PROG-2-12412）；資料來源 core/systems/SeasonChronicle.ts
/**
 * ChronicleModel — 把季報存檔換成畫面要的人物與白話句子（純 TS）。
 * 存檔只存原文整句，所以拿原文回頭認出是哪一國、哪位武將、哪一條軼事；存檔格式與抽選規則都不動，
 * 舊存檔的往期也能顯示白話。認不出來（例如原文改過）就照原文顯示，不放人像。
 */
import { nationDef } from '../../core/systems/RivalNations';
import { NAMED_GOSSIP, PERSONALITY_GOSSIP, WORLD_TREND_FALLBACK, WORLD_TRENDS, type SeasonChronicleState } from '../../core/systems/SeasonChronicle';
import { leaderNameZh } from './LeaderNames';
import { CHRONICLE_TEXT, type ChronicleT, type ChronicleTextKey } from './ChronicleText';

export interface ChronicleSource {
    /** 本季在前，往期接在後面（新的在前） */
    pages: readonly SeasonChronicleState[];
    /** 「第 1 年 秋季」 */
    seasonLabel: (season: number) => string;
    nameOf: (generalId: string) => string | undefined;
    /** 由名字找回武將 id；找不到就畫剪影 */
    idOfName: (name: string) => string | undefined;
    /** 大街上有人找玩家 */
    streetWaiting: boolean;
}

export interface ChronicleNews { id: string; name: string; text: string }
export interface ChronicleView { label: string; heroId: string; trend: string; news: ChronicleNews[]; street: boolean; old: boolean; hasOlder: boolean; hasNewer: boolean }

/** 吳國這則寫的是孫策，不是現任君主 */
const TREND_HERO: Readonly<Record<string, string>> = { wu: 'sun-ce' };
const NAME = '{Name}';

function keyText(key: string, t: ChronicleT, ...args: string[]): string | null {
    return key in CHRONICLE_TEXT ? t(key as ChronicleTextKey, ...args) : null;
}

export function chronicleTrend(raw: string, src: Pick<ChronicleSource, 'nameOf'>, t: ChronicleT): { heroId: string; text: string } {
    if (raw === WORLD_TREND_FALLBACK) return { heroId: '', text: t('ui.chronicle.trend.none') };
    const nation = Object.keys(WORLD_TRENDS).find((id) => WORLD_TRENDS[id] === raw);
    if (!nation) return { heroId: '', text: raw };
    const heroId = TREND_HERO[nation] ?? nationDef(nation)?.leaderId ?? '';
    return { heroId, text: keyText(`ui.chronicle.trend.${nation}`, t, src.nameOf(heroId) || leaderNameZh(heroId) || '') ?? raw };
}

export function chronicleNews(raw: string, src: Pick<ChronicleSource, 'nameOf' | 'idOfName'>, t: ChronicleT): ChronicleNews {
    const named = Object.keys(NAMED_GOSSIP).find((id) => NAMED_GOSSIP[id] === raw);
    if (named) return { id: named, name: src.nameOf(named) ?? '', text: keyText(`ui.chronicle.named.${named.replace(/-/g, '_')}`, t) ?? raw };
    for (const [personality, lines] of Object.entries(PERSONALITY_GOSSIP)) {
        for (let i = 0; i < lines.length; i++) {
            const tail = lines[i].slice(NAME.length);
            if (!lines[i].startsWith(NAME) || !raw.endsWith(tail) || raw.length <= tail.length) continue;
            const name = raw.slice(0, raw.length - tail.length);
            return { id: src.idOfName(name) ?? '', name, text: keyText(`ui.chronicle.gossip.${personality}.${i}`, t) ?? tail };
        }
    }
    return { id: '', name: '', text: raw };
}

/** page 0 是本季，往後是往期 */
export function chronicleView(src: ChronicleSource, page: number, t: ChronicleT): ChronicleView {
    const state = src.pages[page];
    const old = page > 0;
    const { heroId, text } = chronicleTrend(state.trend, src, t);
    const label = src.seasonLabel(state.season);
    return {
        label: old ? t('ui.chronicle.old', label) : label, heroId, trend: text,
        news: state.gossip.map((raw) => chronicleNews(raw, src, t)),
        street: !old && src.streetWaiting, old,
        hasOlder: page < src.pages.length - 1, hasNewer: page > 1,
    };
}

export interface SeasonReportCard { label: string; name: string; text: string; id: string }
/** 季度戰報：四格各一句本季真事（缺的不畫）＋「本季最出風頭的人」 */
export interface SeasonReportView { label: string; cards: SeasonReportCard[]; hero: { id: string; name: string; text: string } | null }

/** 只吃季報現有事實：天下大事、我們這邊的新鮮事（最多兩則）、街上有人找你；沒有就不畫。 */
export function seasonReportOf(view: ChronicleView, t: ChronicleT): SeasonReportView {
    const cards: SeasonReportCard[] = [];
    if (view.trend && view.trend !== t('ui.chronicle.trend.none')) cards.push({ label: t('ui.chronicle.world'), name: '', text: view.trend, id: '' });
    const first = view.news.find((n) => n.id && n.name);
    // 人物塊已經說過的那則不再放進格子
    for (const n of view.news) if (n !== first) cards.push({ label: t('ui.chronicle.ours'), name: n.name, text: n.text, id: n.id });
    if (view.street) cards.push({ label: t('ui.chronicle.street'), name: '', text: t('ui.chronicle.report.street'), id: '' });
    return { label: view.label, cards: cards.slice(0, 4), hero: first ? { id: first.id, name: first.name, text: first.text } : null };
}
