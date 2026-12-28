/**
 * HegemonNews — 讓玩家感覺得到有人在坐大（?rivalGrowth=1）：占城跨門檻、和你接壤、諸侯被誰所滅。
 * 全部用換季前後的城表與本季事件比出來，不存檔。純函式，不碰 cc。
 */
import { type LordWorldEvent } from '../../shared/lords/WorldRules';
import { type WorldMapDef } from '../../shared/lords/WorldState';
import { type WorldCity } from '../../shared/lords/WorldTruth';
import { siegeCityName, siegeLordName, type SiegeTr } from './SiegeText';

export interface HegemonRise {
    readonly lordId: string;
    /** 跨過的最高門檻（百分比） */
    readonly percent: number;
    /** 他離你最近的城；你沒有城或道路不通時沒有 */
    readonly nearestCityId?: string;
}
export interface LordDestroyed { readonly victimId: string; readonly killerId: string }
export interface HegemonNewsData {
    readonly rises: readonly HegemonRise[];
    /** 本季剛和你接壤的霸主（占比到第一個門檻以上） */
    readonly border?: string;
    readonly destroyed: readonly LordDestroyed[];
    /** 本季群雄結盟要對付的霸主 */
    readonly alliance?: string;
}
export const NO_HEGEMON_NEWS: HegemonNewsData = { rises: [], destroyed: [] };

type Cities = Readonly<Record<string, WorldCity>>;

function shares(cities: Cities): Map<string, number> {
    const count = new Map<string, number>();
    let owned = 0;
    for (const c of Object.values(cities)) {
        if (!c.ownerId) continue;
        owned += 1;
        count.set(c.ownerId, (count.get(c.ownerId) ?? 0) + 1);
    }
    count.forEach((n, id) => count.set(id, n / owned));
    return count;
}

function links(map: Pick<WorldMapDef, 'roads'>): Map<string, string[]> {
    const out = new Map<string, string[]>();
    const add = (a: string, b: string): void => { const l = out.get(a); if (l) l.push(b); else out.set(a, [b]); };
    for (const r of map.roads) { add(r.from, r.to); add(r.to, r.from); }
    return out;
}

/** 從玩家的城沿道路往外走，最先碰到的那座 lordId 的城（同步數取城 id 小的）與步數 */
function nearestByRoad(cities: Cities, map: Pick<WorldMapDef, 'roads'>, playerId: string, lordId: string): { id: string; hops: number } | undefined {
    const roads = links(map);
    let front = Object.keys(cities).filter((id) => cities[id].ownerId === playerId);
    const seen = new Set(front);
    for (let hops = 1; front.length > 0; hops++) {
        const next: string[] = [];
        for (const from of front) for (const to of roads.get(from) ?? []) if (!seen.has(to)) { seen.add(to); next.push(to); }
        const hit = next.filter((id) => cities[id]?.ownerId === lordId).sort()[0];
        if (hit) return { id: hit, hops };
        front = next;
    }
    return undefined;
}

export function hegemonNews(before: Cities, after: Cities, events: readonly LordWorldEvent[], map: Pick<WorldMapDef, 'roads'>,
    playerId: string, thresholds: readonly number[]): HegemonNewsData {
    const was = shares(before);
    const now = shares(after);
    const rises: HegemonRise[] = [];
    let top: { id: string; share: number } | undefined;
    for (const [id, share] of Array.from(now.entries())) {
        if (id === playerId) continue;
        const crossed = thresholds.filter((t) => (was.get(id) ?? 0) < t && share >= t);
        if (crossed.length > 0) rises.push({ lordId: id, percent: Math.round(Math.max(...crossed) * 100), nearestCityId: nearestByRoad(after, map, playerId, id)?.id });
        if (share >= Math.min(...thresholds) && (!top || share > top.share)) top = { id, share };
    }
    let border: string | undefined;
    if (top && nearestByRoad(after, map, playerId, top.id)?.hops === 1) {
        const already = (was.get(top.id) ?? 0) >= Math.min(...thresholds) && nearestByRoad(before, map, playerId, top.id)?.hops === 1;
        if (!already) border = top.id;
    }
    const destroyed: LordDestroyed[] = [];
    for (const e of events) {
        if (e.kind !== 'lordFell') continue;
        // 被打掉最後一座城的才有兇手；君主出缺而滅的沒有
        const last = events.filter((x) => x.kind === 'cityCaptured' && x.targetLordId === e.lordId).pop();
        if (last) destroyed.push({ victimId: e.lordId, killerId: last.lordId });
    }
    return { rises, border, destroyed };
}

export function hegemonNewsLines(news: HegemonNewsData, playerId: string, tr: SiegeTr): string[] {
    const name = (id: string): string => (id === playerId ? tr('ui.worldWar.playerName', '你') : siegeLordName(id));
    return [
        ...news.rises.map((r) => (r.nearestCityId
            ? tr('ui.hegemon.rise', '天下大事：{0}已占天下 {1}% 的城，離你最近的是{2}', name(r.lordId), String(r.percent), siegeCityName(r.nearestCityId, tr))
            : tr('ui.hegemon.rise_far', '天下大事：{0}已占天下 {1}% 的城', name(r.lordId), String(r.percent)))),
        ...(news.alliance ? [tr('ui.era.anti', '群雄聯手對抗{0}，彼此停戰', name(news.alliance))] : []),
        ...(news.border ? [tr('ui.hegemon.border', '{0}已和你接壤，下一個可能就是你：可打探虛實，或找盟友', name(news.border))] : []),
        ...news.destroyed.map((d) => tr('ui.hegemon.destroyed', '{0}被{1}所滅', name(d.victimId), name(d.killerId))),
    ];
}
