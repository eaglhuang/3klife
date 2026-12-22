/**
 * LifeStreetBodyModel — 大街全身小人的遠近大小、排開、前後順序與點選（純函式，不依賴 cc）
 *
 *  - 座標與 LifeProtoScene 相同：畫面中心為原點，y 往上；x、y 是腳底位置。
 *  - 透視：地面上緣（groundTopY）最遠、下緣（groundBottomY）最近，身高在兩者之間等比變化。
 *  - 排開只動「站著的人」：走路的人照走，擦身而過時近的蓋住遠的即可，不會左右抖動。
 */
export interface StreetBodyActor {
    readonly id: string;
    /** Q 版全身圖 resources 路徑（有沒有帶 /texture 都可以） */
    readonly path: string;
    readonly x: number;
    readonly y: number;
    readonly facing: 1 | -1;
    readonly walking: boolean;
    /** 正被手指抓著：位置完全照傳入值，也不推開別人 */
    readonly grabbed?: boolean;
}

export interface StreetBodyView {
    readonly w: number;
    readonly h: number;
    readonly groundTopY: number;
    readonly groundBottomY: number;
    readonly portrait: boolean;
}

export interface StreetBodyPlace { readonly id: string; readonly x: number; readonly y: number; readonly h: number }

/** 身高占畫面高的比例：最近處約三成，最遠處只剩三分之一 */
export const STREET_BODY_FRAC = {
    landscape: { near: 0.3, far: 0.1 },
    portrait: { near: 0.2, far: 0.07 },
} as const;

/** 身寬約為身高的幾成（全身圖的平均長寬比） */
export const STREET_BODY_ASPECT = 0.6;
/** 站著的兩人左右至少隔開幾個身寬 */
const SIDE_GAP = 0.85;
/** 左右幾個身寬內算「鄰居」，鄰居的前後至少差地面深度的幾成（避免排成一條線） */
const ROW_REACH = 2.4;
const ROW_GAP = 0.18;
const PASSES = 12;

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

export function streetBodyHeight(view: StreetBodyView, footY: number): number {
    const frac = view.portrait ? STREET_BODY_FRAC.portrait : STREET_BODY_FRAC.landscape;
    const depth = view.groundTopY - view.groundBottomY;
    const far = depth > 0 ? clamp((footY - view.groundBottomY) / depth, 0, 1) : 0;
    return view.h * (frac.near + (frac.far - frac.near) * far);
}

/** 太擠時把站著的人左右、前後錯開；同樣的輸入一定得到同樣的結果，與傳入順序無關 */
export function placeStreetBodies(actors: readonly StreetBodyActor[], view: StreetBodyView): StreetBodyPlace[] {
    const depth = Math.max(0, view.groundTopY - view.groundBottomY);
    const spots = actors.map((a) => ({ a, x: a.x, y: a.y }));
    const standing = spots.filter((s) => !s.a.walking && !s.a.grabbed).sort((p, q) => (p.a.id < q.a.id ? -1 : 1));
    for (let pass = 0; pass < PASSES; pass++) {
        let moved = false;
        for (let i = 0; i < standing.length; i++) {
            for (let j = i + 1; j < standing.length; j++) {
                const p = standing[i];
                const q = standing[j];
                const bodyW = (streetBodyHeight(view, p.y) + streetBodyHeight(view, q.y)) / 2 * STREET_BODY_ASPECT;
                const dx = q.x - p.x;
                const dy = q.y - p.y;
                const pushX = (bodyW * SIDE_GAP - Math.abs(dx)) / 2;
                const pushY = Math.abs(dx) < bodyW * ROW_REACH ? (depth * ROW_GAP - Math.abs(dy)) / 2 : 0;
                if (pushX > 0.5) {
                    const s = dx < 0 ? -1 : 1;
                    p.x -= s * pushX;
                    q.x += s * pushX;
                    moved = true;
                }
                if (pushY > 0.5) {
                    const s = dy < 0 ? -1 : 1;
                    p.y -= s * pushY;
                    q.y += s * pushY;
                    moved = true;
                }
            }
        }
        for (const s of standing) {
            // 只夾住推出來的位移：原本就在畫面外（街道比畫面寬）的人不拉回來
            const edge = Math.max(0, view.w / 2 - streetBodyHeight(view, s.y) * STREET_BODY_ASPECT / 2);
            s.x = clamp(s.x, Math.min(s.a.x, -edge), Math.max(s.a.x, edge));
            s.y = clamp(s.y, Math.min(s.a.y, view.groundBottomY), Math.max(s.a.y, view.groundTopY));
        }
        if (!moved) break;
    }
    return spots.map((s) => ({ id: s.a.id, x: s.x, y: s.y, h: streetBodyHeight(view, s.y) }));
}

/** 畫的順序：遠的先畫、近的後畫（蓋在上面）；同一深度用 id 固定，不會閃 */
export function streetBodyDrawOrder(places: readonly StreetBodyPlace[]): string[] {
    return places.slice().sort((a, b) => b.y - a.y || (a.id < b.id ? -1 : 1)).map((p) => p.id);
}

/** 點到誰：範圍內最上面（最靠近鏡頭）的那位；遠處的人很小，點選範圍不小於 minHalfW */
export function hitStreetBody(x: number, y: number, places: readonly StreetBodyPlace[], minHalfW = 0): string | null {
    const order = streetBodyDrawOrder(places);
    for (let i = order.length - 1; i >= 0; i--) {
        const p = places.find((s) => s.id === order[i])!;
        if (Math.abs(x - p.x) > Math.max(p.h * STREET_BODY_ASPECT / 2, minHalfW)) continue;
        if (y >= p.y - p.h * 0.06 && y <= p.y + p.h * 1.03) return p.id;
    }
    return null;
}
