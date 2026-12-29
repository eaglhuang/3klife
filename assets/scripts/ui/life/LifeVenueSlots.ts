/**
 * LifeVenueSlots — 店內全身小人站位與透視縮放（純函式，不依賴 cc；PROG-2-12531）
 *
 * 資料來自 data/life-venue-slots.json：每店 4～6 個站位（場景底圖 0~1 比例）、近大遠小的縮放區間。
 *  - 站位順序：前 2 格是近處左右兩側，第 3、4 格是遠處。畫面上最多橫式 4 位、直式 3 位（多的不畫，呼叫端列進頭像欄）。
 *  - 小人圖水平夾在可見畫面內（左右各留可見寬 3%），見 venueFigureClampLeft。
 *  - 站位 y 越大越靠近鏡頭：縮放線性內插，畫面順序（遮擋）由近到遠繪製，近的蓋住遠的。
 *  - 直式：底圖等比裁切不拉長（venueArtRect），站位用 portrait 區塊的可見畫面座標；大小再乘 portraitBoost。
 *  - 同一批人每次進店分到的站位固定（以 id 排序，不隨機），所以畫面不會跳來跳去。
 *  - 缺資料或沒人時回空陣列，呼叫端維持現況畫法。
 *  - 本檔不含玩家可見文字。
 */
export interface VenueSlot { readonly x: number; readonly y: number }

/** 直式：centerX＝畫面中央對到底圖的橫向位置（0~1）；slots 的 x＝可見畫面的 0~1，y＝底圖的 0~1 */
export interface VenuePortraitSlots { readonly centerX: number; readonly slots: readonly VenueSlot[] }

/** 店內泡泡：翻譯鍵與中文（翻譯未入表前顯示中文） */
export interface VenueBubble { readonly key: string; readonly zh: string }

/** 店內底圖的寬高比（life/scenes 都是 1280×720） */
export const VENUE_ART_ASPECT = 16 / 9;

/** 店內同時畫出的人數上限：橫式 4、直式 3 */
export const VENUE_FIGURE_CAP_LANDSCAPE = 4;
export const VENUE_FIGURE_CAP_PORTRAIT = 3;
/** 小人圖離可見畫面左右邊的留白，占可見寬的比例 */
export const VENUE_FIGURE_EDGE_FRAC = 0.03;

/** 底圖擺放矩形（畫面中心為原點）；viewW＝可見畫面寬 */
export interface VenueArtRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly viewW: number }

export interface VenueSlotsFile {
    readonly scaleFar: number;
    readonly scaleNear: number;
    readonly farY: number;
    readonly nearY: number;
    readonly portraitBoost: number;
    /** 縮放 1.0 時小人高度占場景底圖高度的比例 */
    readonly bodyHeightFrac: number;
    readonly default: readonly VenueSlot[];
    readonly venues: Readonly<Record<string, readonly VenueSlot[]>>;
    readonly portrait?: { readonly default: VenuePortraitSlots; readonly venues: Readonly<Record<string, VenuePortraitSlots>> };
    readonly bubbles?: Readonly<Record<string, VenueBubble>>;
}

export interface PlacedFigure {
    readonly id: string;
    /** 場景底圖 0~1 比例的腳底位置 */
    readonly x: number;
    readonly y: number;
    /** 小人高度／場景底圖高度 */
    readonly heightFrac: number;
    /** 繪製順序：0 最先畫（最遠），越大越近 */
    readonly order: number;
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** 站位 y 對應的縮放：farY 以上取 scaleFar，nearY 以下取 scaleNear，中間線性內插 */
export function venueSlotScale(file: VenueSlotsFile, y: number): number {
    const span = file.nearY - file.farY;
    if (span <= 0) return file.scaleNear;
    const k = clamp01((y - file.farY) / span);
    return file.scaleFar + (file.scaleNear - file.scaleFar) * k;
}

/** 該店可用站位：先看 venues 覆寫，沒有就用 default */
export function venueSlotsOf(file: VenueSlotsFile, venueId: string): readonly VenueSlot[] {
    const own = file.venues[venueId];
    return own && own.length > 0 ? own : file.default;
}

function portraitOf(file: VenueSlotsFile, venueId: string): VenuePortraitSlots | null {
    const own = file.portrait?.venues[venueId];
    return own && own.slots.length > 0 ? own : file.portrait?.default ?? null;
}

/**
 * 店內底圖要放的位置：橫式填滿畫面；直式等比放大到畫面高、左右裁掉，中央對準該店的 centerX（不露邊）。
 * 底圖節點與小人層要用同一個矩形，小人才會站在畫裡的地上。
 */
export function venueArtRect(file: VenueSlotsFile, venueId: string, viewW: number, viewH: number): VenueArtRect {
    if (!(viewH > viewW)) return { x: -viewW / 2, y: -viewH / 2, w: viewW, h: viewH, viewW };
    const w = Math.max(viewW, viewH * VENUE_ART_ASPECT);
    const cx = portraitOf(file, venueId)?.centerX ?? 0.5;
    const x = Math.min(-viewW / 2, Math.max(viewW / 2 - w, -cx * w));
    return { x, y: -viewH / 2, w, h: viewH, viewW };
}

/** 直式站位換成底圖 0~1 座標（rect 來自 venueArtRect） */
function portraitSlotsInArt(file: VenueSlotsFile, venueId: string, rect: VenueArtRect): readonly VenueSlot[] {
    const p = portraitOf(file, venueId);
    if (!p) return venueSlotsOf(file, venueId);
    return p.slots.map((s) => ({ x: ((s.x - 0.5) * rect.viewW - rect.x) / rect.w, y: s.y }));
}

/**
 * 小人圖水平位置：可見畫面中心為 x=0、寬 viewW，左右各留 viewW×VENUE_FIGURE_EDGE_FRAC。
 * left＝圖的左緣（已含站位錨點位移）、width＝整張圖寬（含兵器）。圖比可用寬還寬就置中。回傳夾好的左緣。
 */
export function venueFigureClampLeft(left: number, width: number, viewW: number): number {
    const margin = viewW * VENUE_FIGURE_EDGE_FRAC;
    if (width > viewW - margin * 2) return -width / 2;
    const lo = -viewW / 2 + margin;
    const hi = viewW / 2 - margin - width;
    return left < lo ? lo : left > hi ? hi : left;
}

/**
 * 把店內的人排進站位。ids 以字串排序後依序分配（固定），超過站位數或人數上限的略過。
 * portrait 為 true 時整體再乘 portraitBoost、人數上限 3；否則上限 4。另外給 rect（venueArtRect 的結果）才改用直式站位。
 * 回傳依 order 由遠到近（order 0 ＝最遠＝y 最小的那位）。
 */
export function placeVenueFigures(file: VenueSlotsFile, venueId: string, ids: readonly string[], portrait: boolean, rect?: VenueArtRect): PlacedFigure[] {
    const slots = portrait && rect ? portraitSlotsInArt(file, venueId, rect) : venueSlotsOf(file, venueId);
    if (slots.length === 0 || ids.length === 0) return [];
    const sorted = ids.slice().sort();
    const cap = portrait ? VENUE_FIGURE_CAP_PORTRAIT : VENUE_FIGURE_CAP_LANDSCAPE;
    const take = Math.min(sorted.length, slots.length, cap);
    const boost = portrait ? file.portraitBoost : 1;
    const placed: Omit<PlacedFigure, 'order'>[] = [];
    for (let i = 0; i < take; i++) {
        const s = slots[i];
        placed.push({ id: sorted[i], x: s.x, y: s.y, heightFrac: file.bodyHeightFrac * venueSlotScale(file, s.y) * boost });
    }
    placed.sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1));
    return placed.map((p, order) => ({ ...p, order }));
}

/** 店內名牌（或泡泡）矩形；x、y 為左下角，單位同畫面單位 */
export interface NametagRect {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

/**
 * 名牌避讓（純函式）：依輸入順序逐一放名牌，碰到已放的名牌或泡泡矩形就往上推到它頂端再加 gap，直到不重疊。
 * 只往上推（名牌掛在頭上）。回傳與輸入同順序、每人一筆的新矩形。
 */
export function separateNametags(boxes: readonly NametagRect[], avoid: readonly NametagRect[], gap: number): NametagRect[] {
    const placed: NametagRect[] = [];
    const obstacles = avoid.slice();
    for (const b of boxes) {
        let y = b.y;
        let guard = 0;
        for (;;) {
            let hit: NametagRect | null = null;
            for (const o of obstacles) {
                if (b.x < o.x + o.w && o.x < b.x + b.w && y < o.y + o.h && o.y < y + b.h) { hit = o; break; }
            }
            if (!hit || guard++ > boxes.length + avoid.length + 2) break;
            y = hit.y + hit.h + gap;
        }
        const r: NametagRect = { id: b.id, x: b.x, y, w: b.w, h: b.h };
        placed.push(r);
        obstacles.push(r);
    }
    return placed;
}
