/**
 * StreetCrowdPlacement — 大街上街坊／路人／狗的落點（純函式，不依賴 cc）
 *
 *  - 只站在石板路面點清單上（直版一組、橫版一組），不站屋頂、舞台、招牌、攤位、布料上；
 *  - 每人佔一格（頭＋名字牌＋左右走動量），彼此不疊，也不壓避讓框（武將、店名、按鈕）；
 *  - 先排進街時看得到的路面點；排不下才往畫面外，再排不下就不上場；
 *  - 座標：世界中心為原點、y 向上；回傳的 y 是腳底。
 */
import type { TalkRect } from '../civilian/PasserbyTalkModel';
import { longStreetFit } from './LifeStreetStyle';

export interface CrowdSpot { x: number; y: number }

export interface CrowdInput {
    count: number;
    /** 頭直徑與名字牌字級 */
    d: number;
    fontSize: number;
    /** 進街時看得到的範圍（世界座標，左緣與寬） */
    view: { x: number; w: number };
    /** 路面點（世界座標的腳底，見 roadSpots），排前面的優先 */
    points: readonly CrowdSpot[];
    avoid: readonly TalkRect[];
    /** 前幾位掛名字牌（街坊）：名字整行在圓框下方，佔位往下多留 */
    named?: number;
}

/** 長街底圖（2048×768，左下為原點）上的石板路面點。直版：開場那一屏的空地在前，中央大道在後（要滑過去）。 */
export const ROAD_POINTS_PORTRAIT: readonly (readonly [number, number])[] = [
    // 開場那一屏：左、右、中輪流排、前後錯開，前四位（街坊）就分得開
    [60, 494], [312, 570], [326, 570], [215, 325], [95, 375], [262, 375],
    [140, 570], [130, 325], [300, 325], [92, 570], [68, 418], [75, 190],
    [915, 325], [1085, 325], [915, 415], [1085, 415], [915, 500], [1085, 500], [915, 590], [1085, 590], [1000, 230],
];
/** 橫版：中央大道與攤位列兩側空地（最下面那條路被按鈕列蓋住，不用） */
export const ROAD_POINTS_LANDSCAPE: readonly (readonly [number, number])[] = [
    [915, 300], [1085, 300], [1000, 395], [915, 488], [1085, 488], [1015, 585],
    [1255, 320], [275, 320], [1000, 195],
];

/** 路面點換成世界座標（跟底圖一起縮放） */
export function roadSpots(portrait: boolean, worldW: number, viewH: number): CrowdSpot[] {
    const fit = longStreetFit(worldW, viewH);
    return (portrait ? ROAD_POINTS_PORTRAIT : ROAD_POINTS_LANDSCAPE).map((p) => ({ x: fit.x + p[0] * fit.k, y: fit.y + p[1] * fit.k }));
}

/** 直版狗站得到的最高路面（地圖單位）：再上去是客棧門前與水池 */
export const DOG_ROAD_TOP_PORTRAIT = 520;

/** 狗能不能站這個落點（世界座標）；橫版路面點都可以 */
export function dogRoadFilter(portrait: boolean, worldW: number, viewH: number): (p: CrowdSpot) => boolean {
    const fit = longStreetFit(worldW, viewH);
    return (p) => !portrait || p.y <= fit.y + DOG_ROAD_TOP_PORTRAIT * fit.k;
}

/**
 * 上方標題列佔掉的範圍（世界座標，整條街寬）：
 * 進街鏡位時被列蓋住的那一條不站人；鏡頭拉到最上緣仍在列底下的也不站人。
 */
export function topBarAvoid(viewH: number, k: number, camY: number, barH: number): TalkRect[] {
    const wide = { x: -1e6, w: 2e6 };
    return [
        { ...wide, y: (viewH / 2 - barH - camY) / k, h: barH / k },
        { ...wide, y: viewH / 2 - barH / k, h: 1e6 },
    ];
}

/** 直拿武將的走動帶（整條街寬，含名牌到彈跳的頭頂）：街坊與路人不站，走過來才不疊在一起 */
export function walkBandAvoid(band: { bottom: number; top: number }, headD: number, tagH: number): TalkRect {
    return { x: -1e6, y: band.bottom - tagH, w: 2e6, h: band.top - band.bottom + tagH + headD * (1 + HOP_REL) };
}

/** 左右走動量（占直徑） */
export const CROWD_ROAM_REL = 0.15;
/** 彈跳時頭頂多出的高度（占直徑） */
const HOP_REL = 0.1;
const GAP = 4;
/** 名字最多幾個字 */
const NAME_CHARS = 4;

/** 一個人在 (x, footY) 佔的框（含名字牌與走動量） */
export function crowdBox(x: number, footY: number, d: number, fontSize: number, named = false): TalkRect {
    const w = Math.max(d, fontSize * NAME_CHARS) + d * CROWD_ROAM_REL * 2;
    const under = named ? fontSize + 4 : (fontSize + 4) / 2;
    return { x: x - w / 2, y: footY - under, w, h: under + d * (1 + HOP_REL) };
}

function hits(a: TalkRect, b: TalkRect, gap: number): boolean {
    return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

export function placeStreetCrowd(i: CrowdInput): CrowdSpot[] {
    const half = crowdBox(0, 0, i.d, i.fontSize).w / 2;
    const seen = (p: CrowdSpot): boolean => p.x - half >= i.view.x && p.x + half <= i.view.x + i.view.w;
    // 畫面外的一律排在畫面內之後
    const cands = i.points.filter(seen).concat(i.points.filter((p) => !seen(p)));
    const out: CrowdSpot[] = [];
    const taken: TalkRect[] = [];
    for (const c of cands) {
        if (out.length >= i.count) break;
        const box = crowdBox(c.x, c.y, i.d, i.fontSize, out.length < (i.named ?? 0));
        if (i.avoid.some((r) => hits(box, r, 0)) || taken.some((r) => hits(box, r, GAP))) continue;
        taken.push(box);
        out.push({ x: c.x, y: c.y });
    }
    return out;
}

/**
 * 路面點分配（純函式）：先留下無名路人的保留名額，街坊最多占到「點數－保留」，狗排在街坊之後，剩下的才給路人。
 * 路面點不夠時也先留路人名額；點數連保留都不夠，狗就不上場、路人拿剩下的。
 */
export function splitCrowdSpots(spots: readonly CrowdSpot[], residents: number, reserve: number, dogOk: (p: CrowdSpot) => boolean = () => true): { residents: CrowdSpot[]; dog: CrowdSpot | null; passerby: CrowdSpot[] } {
    const free = Math.max(0, spots.length - reserve);
    const rCount = Math.max(0, Math.min(residents, free - 1));
    // 狗只挑 dogOk 的石板路點；沒有就不上場
    const rest = spots.slice(rCount);
    const dogAt = free - rCount >= 1 ? rest.findIndex(dogOk) : -1;
    return {
        residents: spots.slice(0, rCount),
        dog: dogAt >= 0 ? rest[dogAt] : null,
        passerby: rest.filter((_, i) => i !== dogAt),
    };
}

/** 頭的方框轉成圓（環形選單避讓用） */
export function rectHeadCircles(rects: readonly TalkRect[]): { x: number; y: number; r: number }[] {
    return rects.map((r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, r: Math.max(r.w, r.h) / 2 }));
}

/** 武將站位＋走動範圍佔的框：頭（至少點擊熱區寬）加名牌 */
export function generalYardRect(spot: { yard: TalkRect }, size: number, tagH: number, tap: number): TalkRect {
    const w = Math.max(size, tap);
    const y = spot.yard;
    return { x: y.x - w / 2, y: y.y - tagH, w: y.w + w, h: y.h + tagH + Math.max(size * 1.2, tap) };
}
