/**
 * CityGossip — 城市數值的街談巷議（純函式，不讀旗標、不碰 GameSession）。
 *
 * 台詞來自 city-stat-gossip.provisional.json：9 個 stat × high/low 各 3 句，共 54 句。
 * 挑句用 seed mod 3，同一 seed 永遠同一句。gossipForCity 只看 value：>= 60 取 high、<= 40 取 low、中間不出話。
 *
 * 檔內 stat key 與 CityItemId 的對應走下方的別名表 GOSSIP_ITEM_ALIAS（一個 gossip key 只對到一個 item）：
 *   dining→catering、tooling→tool、fishery→fishing、agriculture→soil、livestock→herding；
 *   commerce、education、construction、security 同名，直接對應自己。population 檔內沒有台詞，不在表內，永不出話。
 */
import gossipData from '../../../resources/data/city-stat-gossip.provisional.json';
import type { CityItemId } from './CityContract';

export type CityGossipLevel = 'high' | 'low';

interface GossipStat {
    readonly key: string;
    readonly labelZh: string;
    readonly high: readonly string[];
    readonly low: readonly string[];
}

interface GossipFile {
    readonly stats: readonly GossipStat[];
}

/** gossip key → CityItemId 別名表（明示列出；不做字串猜測）。population 無台詞，故不列入。 */
export const GOSSIP_ITEM_ALIAS: Readonly<Partial<Record<string, CityItemId>>> = {
    commerce: 'commerce',
    dining: 'catering',
    education: 'education',
    tooling: 'tool',
    fishery: 'fishing',
    agriculture: 'soil',
    livestock: 'herding',
    security: 'security',
    construction: 'construction',
};

/** 某 gossip key 對應的 CityItemId；沒有對應（含 population、未知 key）回 undefined */
export function itemIdOfGossipKey(statKey: string): CityItemId | undefined {
    return GOSSIP_ITEM_ALIAS[statKey];
}

const HIGH_AT = 60;
const LOW_AT = 40;

const STATS: readonly GossipStat[] = (gossipData as unknown as GossipFile).stats;

/** 依 key 排序後的 stat 表（排序用預設字元序，結果固定） */
const STATS_BY_KEY: readonly GossipStat[] = STATS.slice().sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

function statOf(statKey: string): GossipStat | undefined {
    for (const s of STATS) {
        if (s.key === statKey) return s;
    }
    return undefined;
}

/** seed 取 mod 3，負數與小數也固定落在 0..2 */
function pickIndex(seed: number): number {
    const n = Math.trunc(Number.isFinite(seed) ? seed : 0);
    return ((n % 3) + 3) % 3;
}

/** 某 stat 在某級別下的一句台詞；未知 key 回空字串 */
export function gossipLinesOf(statKey: string, level: CityGossipLevel, seed: number): string {
    const stat = statOf(statKey);
    if (!stat) return '';
    const lines = level === 'high' ? stat.high : stat.low;
    return lines[pickIndex(seed)] ?? '';
}

/**
 * 城市各項數值 → 至多 3 句台詞。依 gossip key 排序，只取會出話的項目（value >= 60 出 high，value <= 40 出 low，其餘不出）。
 * 每個 gossip key 先經別名表對到一個 item id，再找該 id 的第一筆；沒有別名的 key（population）不出話。
 */
export function gossipForCity(items: readonly { readonly id: string; readonly value: number }[], seed: number): string[] {
    const out: string[] = [];
    for (const stat of STATS_BY_KEY) {
        if (out.length >= 3) break;
        const itemId = itemIdOfGossipKey(stat.key);
        if (itemId === undefined) continue;
        const item = items.find(it => it.id === itemId);
        if (!item) continue;
        const v = item.value;
        if (v >= HIGH_AT) {
            out.push(gossipLinesOf(stat.key, 'high', seed));
        } else if (v <= LOW_AT) {
            out.push(gossipLinesOf(stat.key, 'low', seed));
        }
    }
    return out;
}

/** 檔內總句數（測試與守門用） */
export function gossipLineCount(): number {
    let n = 0;
    for (const s of STATS) n += s.high.length + s.low.length;
    return n;
}
