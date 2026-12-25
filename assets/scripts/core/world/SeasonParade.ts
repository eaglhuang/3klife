/**
 * SeasonParade — 季末天下「一起演」的資料整理（PROG-2-12403，純邏輯，不依賴 cc）。
 *
 * 只做顯示：把本季事件排成「誰、從哪座城到哪座城、結果怎樣」的清單與播放步驟，不改勢力模擬與勝負。
 * - 同一諸侯的事件排在一起；和玩家有關的排最前面。
 * - 攻打／結盟的起點＝該諸侯離目標最近的城；部族來犯的起點＝部族寨城。
 * - 事件超過 MAX_SINGLE_STEPS 則時，同一諸侯合併成一步，全長仍約 TOTAL_SEC 秒。
 */
import type { GradedEvent, RumorRecord, ShowGrade } from './SeasonShowTypes';
import type { RevealedRumor } from './SeasonShowHeadlines';
import { CITY_CAPTURED_KIND, CITY_DEFECTION_KIND } from './SeasonShowCityCapture';
import { aboutYouOf, ABOUT_RANK, KEEP_WHEN_NONE, summarizeKinds, type AboutYouContext } from './ParadeAboutYou';

export type ParadeType = 'attack' | 'ally' | 'truce' | 'raid' | 'disaster' | 'good' | 'trade' | 'envoy' | 'other';

export interface ParadeItem {
    readonly eventId: string;
    /** 這則算在誰頭上（勢力／君主／部族 id）；沒有主事者為 '' */
    readonly lord: string;
    readonly type: ParadeType;
    /** 起點城（沒有箭頭的事件為 null） */
    readonly from: string | null;
    readonly to: string | null;
    readonly text: string;
    /** 起因（面板第一行）；企劃文字未接前為 undefined，面板就不顯示那行 */
    readonly cause?: string;
    readonly mine: boolean;
    readonly rumor: boolean;
    readonly tribe: boolean;
}

export interface ParadeGroup {
    readonly lord: string;
    readonly tribe: boolean;
    readonly mine: boolean;
    /** items 裡的索引 */
    readonly indexes: number[];
}

export interface Parade {
    readonly items: ParadeItem[];
    readonly groups: ParadeGroup[];
    /** 每一步要一起說明的 items 索引 */
    readonly steps: number[][];
    readonly stepSec: number;
    /** 上季傳聞的揭曉（只進清單） */
    readonly reveals: string[];
    /** 本季易主的城數；只有開啟易主動態時才有 */
    readonly ownerChanges?: number;
    /** 「和你有關」模式：沒進 steps、只在清單與摘要出現的 items 索引（易主城仍要由呼叫端更新歸屬） */
    readonly collapsed?: number[];
    /** 收起事件的一行摘要（沒有收起事件為 ''） */
    readonly summary?: string;
}

export interface ParadeInput {
    readonly events: readonly GradedEvent[];
    readonly rumors?: readonly RumorRecord[];
    readonly revealed?: readonly RevealedRumor[];
    /** 城座標（任一平面座標）；找不到回 null */
    pos(cityId: string): { x: number; y: number } | null;
    /** 城 id → 目前持有勢力 id */
    readonly cityOwner: ReadonlyMap<string, string>;
    cityName(cityId: string): string;
    lordName(lord: string, tribe: boolean): string;
    /** 翻譯（key → 預設繁中由呼叫端提供） */
    text(key: string): string;
    /** 易主動態（PROG-2-12620）：給了才寫出「從誰手中」與易主城數；回傳這個 id 叫不叫得出名字 */
    ownerChange?: { isKnown(lord: string): boolean };
    /** 物價事件的貨名（goodsId → 顯示名）；查不到就用不帶貨名的句子 */
    goodsName?: (goodsId: string) => string;
    /** 和你有關（選填）：給了才把玩家／盟友／宿敵的事件排前面逐一演，其餘收成一行；沒給行為不變 */
    aboutYou?: AboutYouContext;
}

export const MAX_SINGLE_STEPS = 8;
export const TOTAL_SEC = 13;
export const STEP_MIN_SEC = 1.4;
export const STEP_MAX_SEC = 2.6;
export const FRONTIER_KIND = 'raid';

export const PARADE_TEXTS: Readonly<Record<string, string>> = {
    'season_show.parade.captured': '{a}攻打{city}，拿下了',
    'season_show.parade.defection': '{city}倒向{a}',
    'season_show.parade.capturedFrom': '{a}從{b}手中拿下{city}',
    'season_show.parade.defectionFrom': '{city}離開{b}，倒向{a}',
    'season_show.parade.war': '{a}攻打{city}，雙方交戰',
    'season_show.parade.warWin': '{a}攻打{city}，打贏了',
    'season_show.parade.warLose': '{a}攻打{city}，退兵了',
    'season_show.parade.alliance': '{a}與{b}結盟，成了盟友',
    'season_show.parade.marriage': '{a}與{b}結親，親上加親',
    'season_show.parade.truce': '{a}與{b}議和，暫時休兵',
    'season_show.parade.raid': '{a}侵擾{city}，搶了一把',
    'season_show.parade.disaster': '{city}遭災，百姓受苦',
    'season_show.parade.unrest': '{city}民變，人心不安',
    'season_show.parade.harvest': '{city}豐收，糧倉滿了',
    'season_show.parade.festival': '{city}辦節慶，熱鬧一場',
    'season_show.parade.general_died': '{city}傳來噩耗，名將去世',
    'season_show.parade.general_captured': '{a}在{city}俘虜敵將',
    'season_show.parade.other': '{city}有事發生',
    'season_show.parade.price_surge': '{city}的{goods}漲價了',
    'season_show.parade.price_surge_plain': '{city}物價上漲',
    'season_show.parade.trade': '{a}的商隊前往{b}做買賣',
    'season_show.parade.gift': '{a}派人給{b}送禮',
    'season_show.parade.diplomacy': '{a}的使節拜訪{b}',
    'season_show.parade.summit': '{a}與{b}會盟商議',
    'season_show.parade.summary': '其餘諸侯：{list}',
    'season_show.parade.sum.war': '交戰',
    'season_show.parade.sum.alliance': '結盟',
    'season_show.parade.sum.truce': '議和',
    'season_show.parade.sum.trade': '通商',
    'season_show.parade.sum.gift': '送禮',
    'season_show.parade.sum.diplomacy': '往來',
    'season_show.parade.sum.disaster': '災變',
    'season_show.parade.sum.good': '喜事',
    'season_show.parade.sum.other': '其他',
    'season_show.parade.rumor': '（傳聞）{text}',
    'season_show.parade.confirmed': '先前的傳聞：證實了',
    'season_show.parade.refuted': '先前的傳聞：原來是訛傳',
};

const GRADE_RANK: Readonly<Record<ShowGrade, number>> = { S: 4, A: 3, B: 2, C: 1, D: 0 };

function typeOf(kind: string): ParadeType {
    switch (kind) {
        case CITY_CAPTURED_KIND: case CITY_DEFECTION_KIND: case 'war': case 'city_attacked': case 'general_captured': return 'attack';
        case 'alliance': case 'marriage': return 'ally';
        case 'truce': case 'peace': return 'truce';
        case FRONTIER_KIND: return 'raid';
        case 'disaster': case 'unrest': case 'general_died': return 'disaster';
        case 'harvest': case 'festival': return 'good';
        case 'trade': return 'trade';
        case 'gift': case 'diplomacy': case 'summit': return 'envoy';
        default: return 'other';
    }
}

function textKey(g: GradedEvent, goods: string): string {
    const kind = g.event.kind;
    if (kind === CITY_CAPTURED_KIND) return 'season_show.parade.captured';
    if (kind === 'price_surge') return goods ? 'season_show.parade.price_surge' : 'season_show.parade.price_surge_plain';
    if (kind === 'war' || kind === 'city_attacked') {
        const o = g.event.outcome;
        return o === 'win' ? 'season_show.parade.warWin' : o === 'lose' ? 'season_show.parade.warLose' : 'season_show.parade.war';
    }
    const key = `season_show.parade.${kind}`;
    return key in PARADE_TEXTS ? key : 'season_show.parade.other';
}

/** 該勢力離目標最近的城（不含目標本身）。 */
export function nearestOwnedCity(
    lord: string, target: string, cityOwner: ReadonlyMap<string, string>, pos: ParadeInput['pos'],
): string | null {
    const t = pos(target);
    if (!t) return null;
    let best: string | null = null;
    let bestD = Infinity;
    cityOwner.forEach((owner, id) => {
        if (owner !== lord || id === target) return;
        const p = pos(id);
        if (!p) return;
        const d = Math.hypot(p.x - t.x, p.y - t.y);
        if (d < bestD || (d === bestD && best !== null && id < best)) {
            bestD = d;
            best = id;
        }
    });
    return best;
}

/** 易主事件且說得出原主：改用帶原主的句子。 */
function ownerChangeKey(g: GradedEvent, isKnown: (lord: string) => boolean): string | null {
    const [to, from] = g.event.actorIds ?? [];
    if (!to || !from || to === from || !isKnown(from)) return null;
    if (g.event.kind === CITY_CAPTURED_KIND) return 'season_show.parade.capturedFrom';
    return g.event.kind === CITY_DEFECTION_KIND ? 'season_show.parade.defectionFrom' : null;
}

export function buildParade(input: ParadeInput, tribeCamps: Readonly<Record<string, string>>): Parade {
    const rumored = new Set((input.rumors ?? []).map((r) => r.truthEventId ?? r.sourceEventId));
    const fill = (key: string, p: Record<string, string>): string =>
        input.text(key).replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? p[k] : m));

    const built = input.events.filter((g) => g.grade !== 'D').map((g) => {
        const e = g.event;
        const actors = e.actorIds ?? [];
        const tribe = e.kind === FRONTIER_KIND && !!tribeCamps[actors[0] ?? ''];
        const type = typeOf(e.kind);
        const lord = actors[0] ?? '';
        const to = e.cityId ?? null;
        let from: string | null = null;
        if (to && lord) {
            if (tribe) from = tribeCamps[lord];
            else if (type === 'attack' || type === 'raid') from = nearestOwnedCity(lord, to, input.cityOwner, (id) => input.pos(id));
            else if (type === 'ally' || type === 'truce' || type === 'trade' || type === 'envoy') from = nearestOwnedCity(lord, to, input.cityOwner, (id) => input.pos(id));
        }
        const rumor = g.grade === 'C' && rumored.has(e.id);
        const city = to ? input.cityName(to) : '';
        const fromKey = input.ownerChange ? ownerChangeKey(g, (id) => input.ownerChange!.isKnown(id)) : null;
        const goods = e.kind === 'price_surge' && e.goodsId && input.goodsName ? input.goodsName(e.goodsId) : '';
        let text = fill(fromKey ?? textKey(g, goods), {
            a: lord ? input.lordName(lord, tribe) : '',
            b: actors[1] ? input.lordName(actors[1], false) : '',
            city,
            goods,
        });
        if (rumor) text = fill('season_show.parade.rumor', { text });
        const about = input.aboutYou ? aboutYouOf(e, input.aboutYou, (id) => input.cityOwner.get(id)) : null;
        const item: ParadeItem = { eventId: e.id, lord, type, from: from !== to ? from : null, to, text, mine: !!e.involvesPlayer || g.grade === 'S' || about === 'you', rumor, tribe };
        return { item, rank: GRADE_RANK[g.grade], magnitude: e.magnitude ?? 0, about, kind: e.kind };
    });

    // 同一諸侯連在一起；有玩家相關的諸侯排最前，再看分級與規模
    const byLord = new Map<string, typeof built>();
    for (const b of built) {
        const key = `${b.item.tribe ? 't:' : ''}${b.item.lord}`;
        const arr = byLord.get(key);
        if (arr) arr.push(b);
        else byLord.set(key, [b]);
    }
    const aboutRank = (b: typeof built[number]): number => (b.about ? ABOUT_RANK[b.about] : 0);
    const order = (a: typeof built[number], b: typeof built[number]): number =>
        aboutRank(b) - aboutRank(a) || Number(b.item.mine) - Number(a.item.mine) || b.rank - a.rank || b.magnitude - a.magnitude || (a.item.eventId < b.item.eventId ? -1 : 1);
    const lists = Array.from(byLord.values()).map((l) => l.slice().sort(order)).sort((a, b) => order(a[0], b[0]));

    const items: ParadeItem[] = [];
    const flat: typeof built = [];
    const groups: ParadeGroup[] = lists.map((list) => {
        const indexes = list.map((b) => { flat.push(b); return items.push(b.item) - 1; });
        return { lord: list[0].item.lord, tribe: list[0].item.tribe, mine: list.some((b) => b.item.mine), indexes };
    });
    let steps = items.length <= MAX_SINGLE_STEPS ? items.map((_i, i) => [i]) : groups.map((g) => g.indexes);
    let collapsed: number[] | undefined;
    let summary: string | undefined;
    if (input.aboutYou) {
        const keep = new Set<number>();
        flat.forEach((b, i) => { if (b.about || b.item.mine) keep.add(i); });
        if (keep.size === 0) {
            // 都和你無關：挑最重要的幾筆照演，不變成空演出
            flat.map((b, i) => ({ b, i }))
                .sort((x, y) => y.b.rank - x.b.rank || y.b.magnitude - x.b.magnitude || (x.b.item.eventId < y.b.item.eventId ? -1 : 1))
                .slice(0, KEEP_WHEN_NONE).forEach((x) => keep.add(x.i));
        }
        collapsed = flat.map((_b, i) => i).filter((i) => !keep.has(i));
        summary = summarizeKinds(collapsed.map((i) => flat[i].kind), (k) => input.text(k));
        const kept = groups.map((g) => g.indexes.filter((i) => keep.has(i))).filter((l) => l.length > 0);
        steps = keep.size <= MAX_SINGLE_STEPS ? kept.reduce<number[]>((a, l) => a.concat(l), []).map((i) => [i]) : kept;
    }
    const stepSec = Math.min(STEP_MAX_SEC, Math.max(STEP_MIN_SEC, TOTAL_SEC / Math.max(1, steps.length)));
    const reveals = (input.revealed ?? []).map((r) => input.text(
        r.record.verdict === 'refuted' ? 'season_show.parade.refuted' : 'season_show.parade.confirmed'));
    const extra = collapsed ? { collapsed, summary: summary ?? '' } : {};
    if (!input.ownerChange) return { items, groups, steps, stepSec, reveals, ...extra };
    const changed = new Set(input.events
        .filter((g) => g.grade !== 'D' && (g.event.kind === CITY_CAPTURED_KIND || g.event.kind === CITY_DEFECTION_KIND))
        .map((g) => g.event.cityId));
    return { items, groups, steps, stepSec, reveals, ownerChanges: changed.size, ...extra };
}
