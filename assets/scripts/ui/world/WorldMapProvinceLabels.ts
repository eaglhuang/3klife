/**
 * WorldMapProvinceLabels — 一倍時的州名與諸侯旗號（純邏輯，不依賴 cc，方便測試）（PROG-2-12379）
 *
 * - provinceOwner：州內城的多數持有者（有名字的勢力才算）。
 * - placeBoxes：相鄰州的牌子重疊時往下讓開，不互相蓋住。
 * - placePlatesClear：直式用，州牌互不重疊、也不壓已顯示的城名與城標。
 */

/** 縮放到這個倍數以上才出城名；以下只顯示州名與諸侯旗號。 */
export const CITY_NAME_ZOOM = 1.5;

export interface OwnerLike {
    readonly colorHex: string;
    readonly name?: string;
    readonly nationId?: string;
}

/** 旗號底色偏淺（例如「我軍」米白）時字要用深色，否則淺字疊淺底看不清 */
export function plateNeedsDarkText(hex: string): boolean {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return true;
    const n = parseInt(m[1], 16);
    return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 165;
}

/** 州內城的多數持有者；同票取先出現的。沒有具名持有者回 null。prefer：指定勢力在州內有城就用它（開局城主表開著時和州色一致）。 */
export function provinceOwner(cityIds: readonly string[], owners: ReadonlyMap<string, OwnerLike>, prefer?: string): OwnerLike | null {
    if (prefer) {
        const hit = cityIds.map((id) => owners.get(id)).find((o) => o?.name && o.nationId === prefer);
        if (hit) return hit;
    }
    const count = new Map<string, { n: number; owner: OwnerLike }>();
    for (const id of cityIds) {
        const o = owners.get(id);
        if (!o || !o.name) continue;
        const e = count.get(o.name);
        if (e) e.n++;
        else count.set(o.name, { n: 1, owner: o });
    }
    let best: { n: number; owner: OwnerLike } | null = null;
    // 同數時不算我軍（和城主表的州歸屬一致）
    for (const e of Array.from(count.values())) if (!best || e.n > best.n || (e.n === best.n && best.owner.nationId === 'player')) best = e;
    return best ? best.owner : null;
}

export interface LabelBox {
    x: number;
    y: number;
    readonly w: number;
    readonly h: number;
}

/** 可放置的範圍（中心座標系，與牌子同一座標）；牌子整塊都要在範圍內。 */
export interface LabelBounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
}

function overlapsBox(a: LabelBox, b: LabelBox): boolean {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

function insideBounds(b: LabelBox, bounds: LabelBounds): boolean {
    return b.x - b.w / 2 >= bounds.minX && b.x + b.w / 2 <= bounds.maxX
        && b.y - b.h / 2 >= bounds.minY && b.y + b.h / 2 <= bounds.maxY;
}

function clampInto(b: LabelBox, bounds: LabelBounds): LabelBox {
    const x = Math.min(Math.max(b.x, bounds.minX + b.w / 2), Math.max(bounds.minX + b.w / 2, bounds.maxX - b.w / 2));
    const y = Math.min(Math.max(b.y, bounds.minY + b.h / 2), Math.max(bounds.minY + b.h / 2, bounds.maxY - b.h / 2));
    return { x, y, w: b.w, h: b.h };
}

/** 由近到遠一圈圈找第一個放得下的位置（每圈 16 個方向，從正下方開始）；16 個牌高以內都沒有就回 null。 */
function nearestFree(start: LabelBox, ok: (b: LabelBox) => boolean): LabelBox | null {
    if (ok(start)) return start;
    const step = start.h / 4;
    if (!(step > 0)) return null;
    for (let ring = 1; ring <= 64; ring++) {
        for (let k = 0; k < 16; k++) {
            // 0, 1, -1, 2, -2…：先正下方，再往兩側展開到正上方
            const side = k % 2 === 1 ? (k + 1) / 2 : -k / 2;
            const ang = -Math.PI / 2 + (side * Math.PI) / 8;
            const c: LabelBox = { x: start.x + Math.cos(ang) * step * ring, y: start.y + Math.sin(ang) * step * ring, w: start.w, h: start.h };
            if (ok(c)) return c;
        }
    }
    return null;
}

/**
 * 依序放置（中心座標，y 向上）：與已放的重疊就讓開。回傳新座標，不改輸入。
 * - 不給 bounds：與舊版相同，一律往下讓開。
 * - 給 bounds：原位放得下就原位；放不下就由近到遠找最近的空位（同距離先往下），牌子不會被推離本州太遠；
 *   附近都沒空位才退回沿四個方向讓開，再不行就夾回框內（允許少量重疊）。
 */
export function placeBoxes(boxes: readonly LabelBox[], gap = 2, bounds?: LabelBounds): LabelBox[] {
    const placed: LabelBox[] = [];
    // 依方向逐步讓開：dx/dy 為方向單位（y 向上，所以「往下」是 dy = -1）
    const shiftAway = (start: LabelBox, dx: number, dy: number): LabelBox => {
        const b: LabelBox = { ...start };
        for (let guard = 0; guard < boxes.length; guard++) {
            const hit = placed.find((p) => overlapsBox(p, b));
            if (!hit) break;
            if (dy !== 0) b.y = hit.y + dy * ((hit.h + b.h) / 2 + gap);
            if (dx !== 0) b.x = hit.x + dx * ((hit.w + b.w) / 2 + gap);
        }
        return b;
    };
    const fits = (b: LabelBox): boolean => !placed.some((p) => overlapsBox(p, b));
    for (const src of boxes) {
        const start: LabelBox = { x: src.x, y: src.y, w: src.w, h: src.h };
        const down = shiftAway(start, 0, -1);
        if (!bounds) {
            placed.push(down);
            continue;
        }
        const near = nearestFree(start, (c) => insideBounds(c, bounds) && fits(c));
        if (near) {
            placed.push(near);
            continue;
        }
        const options = [down, shiftAway(start, 0, 1), shiftAway(start, 1, 0), shiftAway(start, -1, 0)];
        const ok = options.find((c) => insideBounds(c, bounds) && fits(c));
        placed.push(ok ?? clampInto(start, bounds));
    }
    return placed;
}

/**
 * 直式州牌：依序找最近的空位，和已放的州牌、obstacles（城名、玩家城）都不重疊；
 * 找不到時先放棄避城名（州牌之間仍不疊），再不行夾回框內。回傳順序同輸入。
 */
export function placePlatesClear(
    boxes: readonly LabelBox[], gap: number, bounds: LabelBounds,
    obstacles: readonly { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }[],
): LabelBox[] {
    const placed: LabelBox[] = [];
    const apart = (c: LabelBox): boolean => !placed.some((p) => overlapsBox(p, { x: c.x, y: c.y, w: c.w + gap * 2, h: c.h + gap * 2 }));
    const clear = (c: LabelBox): boolean => !obstacles.some((o) => c.x - c.w / 2 < o.x1 && c.x + c.w / 2 > o.x0 && c.y - c.h / 2 < o.y1 && c.y + c.h / 2 > o.y0);
    for (const src of boxes) {
        const start = clampInto(src, bounds);
        const spot = nearestFree(start, (c) => insideBounds(c, bounds) && apart(c) && clear(c))
            ?? nearestFree(start, (c) => insideBounds(c, bounds) && apart(c));
        placed.push(spot ?? start);
    }
    return placed;
}
