/**
 * CityRecentEvents — 大地圖資訊卡「近三季大事」（純邏輯，不依賴 cc）。
 *
 * 只收玩家確實知道的事：季末事件 S／A／B 級（城池易主、叛變、結盟）與大勢外交（交易、送禮、修好、會盟）。
 * C／D 級可能只是傳聞（SeasonRumorFeed 只對 C 級下手），一律不收，傳聞不會被寫成事實。
 * 外交類只在 worldDiplomacy 旗標開著時收。紀錄可由季事件重算（外交類除外，見 WorldMapEntry 的說明）。
 * 去重：同一次易主若已在逐城易主紀錄（CityOwnerHistory）裡，就不再列一次。
 * 文字走 t(key, zhTW) 注入；申請檔見 i18n-requests/PROG-2-12646.json。
 */
import type { CityOwnerHistory, Translate } from './CityOwnerHistory';
import { seasonWhen, fillSlots } from './CityOwnerHistory';
import type { GradedEvent } from './SeasonShowTypes';

export const RECENT_EVENT_SEASONS = 3;
export const RECENT_EVENT_MAX = 5;
/** 一行最多的字寬（全形字算 1、半形算 0.55）；卡片寬 300、字級 14 時約 20 個全形字 */
export const EVENT_LINE_UNITS = 19;

export type CityEventKind = 'captured' | 'defection' | 'alliance' | 'trade' | 'gift' | 'diplomacy' | 'summit';

export interface CityEventRecord {
    readonly id: string;
    /** 絕對季序（0 起算） */
    readonly season: number;
    readonly kind: CityEventKind;
    readonly cityId: string;
    /** 主動方（拿下城的勢力／送禮方…） */
    readonly actor: string;
    /** 對象（原主／受禮方…）；可能是 'player' */
    readonly target: string | null;
}

const KIND_OF: Readonly<Record<string, CityEventKind>> = {
    city_captured: 'captured', defection: 'defection', alliance: 'alliance',
    trade: 'trade', gift: 'gift', diplomacy: 'diplomacy', summit: 'summit',
};
const DIPLOMACY_KINDS: readonly CityEventKind[] = ['trade', 'gift', 'diplomacy', 'summit'];
const KNOWN_GRADES: readonly string[] = ['S', 'A', 'B'];

/** 本季已分級事件 → 資訊卡紀錄；C／D 級與不認得的種類略過；外交類在 diplomacyOn 關閉時略過。 */
export function recordsFromGraded(graded: readonly GradedEvent[], season: number, diplomacyOn: boolean): CityEventRecord[] {
    const out: CityEventRecord[] = [];
    for (const g of graded) {
        const kind = KIND_OF[g.event.kind];
        const actors = g.event.actorIds ?? [];
        if (!kind || !g.event.cityId || !actors[0] || !KNOWN_GRADES.includes(g.grade)) continue;
        if (DIPLOMACY_KINDS.includes(kind) && !diplomacyOn) continue;
        out.push({ id: g.event.id, season, kind, cityId: g.event.cityId, actor: actors[0], target: actors[1] ?? null });
    }
    return out;
}

/** 某城近三季大事（最多 5 筆，新的在前）；已在易主紀錄裡的易主／叛變不再列。 */
export function recentEventsOf(
    records: readonly CityEventRecord[], cityId: string, current: number | null, history: CityOwnerHistory,
): CityEventRecord[] {
    if (current === null) return [];
    const seen = new Set<string>();
    const mine: CityEventRecord[] = [];
    for (const r of records) {
        if (r.cityId !== cityId || seen.has(r.id)) continue;
        if (r.season > current || r.season <= current - RECENT_EVENT_SEASONS) continue;
        if ((r.kind === 'captured' || r.kind === 'defection')
            && (history[cityId] ?? []).some((h) => h.season === r.season && h.toNation === r.actor)) continue;
        seen.add(r.id);
        mine.push(r);
    }
    // 季序大的在前；同季保留後來者在前
    return mine.map((r, i) => ({ r, i })).sort((a, b) => (b.r.season - a.r.season) || (b.i - a.i)).map((x) => x.r).slice(0, RECENT_EVENT_MAX);
}

function units(ch: string): number {
    return ch.charCodeAt(0) < 0x2e80 ? 0.55 : 1;
}

/** 過長就截短加「…」，手機寬度下不會超出卡片。 */
export function fitLine(text: string, maxUnits: number = EVENT_LINE_UNITS): string {
    let used = 0;
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
        used += units(chars[i]);
        if (used > maxUnits) {
            let cut = i;
            let w = 0;
            for (let j = 0; j < cut; j++) w += units(chars[j]);
            while (cut > 0 && w + 1 > maxUnits) { cut--; w -= units(chars[cut]); }
            return chars.slice(0, cut).join('') + '…';
        }
    }
    return text;
}

const TEXTS: Readonly<Record<CityEventKind, [string, string]>> = {
    captured: ['world.map.card.ev.captured', '{1}自{2}手中奪得'],
    defection: ['world.map.card.ev.defection', '倒向{1}（原屬{2}）'],
    alliance: ['world.map.card.ev.alliance', '{1}與{2}結盟'],
    trade: ['world.map.card.ev.trade', '{1}與{2}通商'],
    gift: ['world.map.card.ev.gift', '{1}贈禮予{2}'],
    diplomacy: ['world.map.card.ev.diplomacy', '{1}與{2}修好'],
    summit: ['world.map.card.ev.summit', '{1}與{2}會盟'],
};

export function eventLine(
    r: CityEventRecord, current: number | null, nameOf: (nationId: string) => string | undefined, t: Translate,
): string {
    const nm = (id: string | null): string => id === 'player' ? t('world.map.card.ev.player', '你')
        : id ? (nameOf(id) ?? t('world.map.owner.some', '有主')) : t('world.map.owner.none', '無主');
    const [key, zh] = TEXTS[r.kind];
    const body = fillSlots(t(key, zh), { 1: nm(r.actor), 2: nm(r.target) });
    const when = seasonWhen(r.season, current, t);
    return fitLine(when ? fillSlots(t('world.map.card.ev.line', '{0}：{1}'), { 0: when, 1: body }) : body);
}

/** 資訊卡要加的段落（標題＋事件行）；沒有大事回空陣列，畫面不顯示該段。 */
export function recentEventLines(
    records: readonly CityEventRecord[], cityId: string, current: number | null, history: CityOwnerHistory,
    nameOf: (nationId: string) => string | undefined, t: Translate,
): string[] {
    const list = recentEventsOf(records, cityId, current, history);
    if (list.length === 0) return [];
    return [t('world.map.card.ev.title', '近三季大事'), ...list.map((r) => eventLine(r, current, nameOf, t))];
}
