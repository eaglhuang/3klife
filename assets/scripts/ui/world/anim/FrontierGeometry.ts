/**
 * FrontierGeometry — 邊疆部族剪影的純資料與座標計算（不依賴 cc，可單元測試）。
 * 讀 world-geo.v1.json 的 frontier 段、把據點推到地圖邊緣、組小隊伍的 AnimJob。
 */
import type { AnimJob, MapPt } from './WorldMapContracts';

export type FrontierAct = 'invade' | 'raid' | 'tribute' | 'peace' | 'revolt';

/** world-geo frontier 段的欄位（只取畫面用到的）。 */
export interface FrontierDef {
    readonly id: string;
    readonly tribeId: string;
    readonly homeCityId: string;
    readonly homeLon: number;
    readonly homeLat: number;
    readonly leaderId: string;
    readonly offMapEdge?: 'north' | 'south' | 'east' | 'west';
}

/** 部族占位色（暫定）。 */
const TRIBE_COLORS: Readonly<Record<string, string>> = {
    xiongnu: '#7a3b2e',
    qiang: '#8a6a3c',
    wuhuan: '#5c4a7a',
    xianbei: '#3f6b6b',
    nanman: '#4c7a3a',
    shanyue: '#2f5f7a',
};

const EDGE_MARGIN = 0.035;

export function tribeColorHex(tribeId: string): string {
    return TRIBE_COLORS[tribeId.toLowerCase()] ?? '#6b5a48';
}

/** 解析 world-geo 的 frontier 段；欄位缺漏的條目略過。 */
export function parseFrontier(raw: unknown): FrontierDef[] {
    if (!Array.isArray(raw)) return [];
    const out: FrontierDef[] = [];
    for (const r of raw) {
        if (!r || typeof r !== 'object') continue;
        const o = r as Record<string, unknown>;
        if (typeof o.id !== 'string' || typeof o.tribeId !== 'string' || typeof o.homeLon !== 'number' || typeof o.homeLat !== 'number') continue;
        const edge = o.offMapEdge;
        out.push({
            id: o.id,
            tribeId: o.tribeId,
            homeCityId: typeof o.homeCityId === 'string' ? o.homeCityId : '',
            homeLon: o.homeLon,
            homeLat: o.homeLat,
            leaderId: typeof o.leaderId === 'string' ? o.leaderId : '',
            offMapEdge: edge === 'north' || edge === 'south' || edge === 'east' || edge === 'west' ? edge : undefined,
        });
    }
    return out;
}

/** 把部族據點推到地圖邊緣（0..1）。未指定邊時取離據點最近的邊。 */
export function edgePoint(home: MapPt, edge?: FrontierDef['offMapEdge']): MapPt {
    let e = edge;
    if (!e) {
        const d = { west: home.x, east: 1 - home.x, north: home.y, south: 1 - home.y };
        e = (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[b] < d[a] ? b : a));
    }
    switch (e) {
        case 'north':
            return { x: home.x, y: EDGE_MARGIN };
        case 'south':
            return { x: home.x, y: 1 - EDGE_MARGIN };
        case 'west':
            return { x: EDGE_MARGIN, y: home.y };
        default:
            return { x: 1 - EDGE_MARGIN, y: home.y };
    }
}

/**
 * 產生邊疆小隊伍的 AnimJob：入侵／劫掠／朝貢／議和是剪影 → 邊州城；叛亂是邊州城 → 剪影方向。
 */
export function buildFrontierJob(id: string, tribeId: string, act: FrontierAct, silhouette: MapPt, cityPt: MapPt, durationSec = 4): AnimJob {
    const path = act === 'revolt' ? [cityPt, silhouette] : [silhouette, cityPt];
    return { id, kind: 'frontier', durationSec, path, colorHex: tribeColorHex(tribeId), frontier: { tribeId, act } };
}

