/**
 * WorldMapProvinceLabels — 一倍時的州名與諸侯旗號（純邏輯，不依賴 cc，方便測試）（PROG-2-12379）
 *
 * - provinceOwner：州內城的多數持有者（有名字的勢力才算）。
 * - placeBoxes：相鄰州的牌子重疊時往下讓開，不互相蓋住。
 */

/** 縮放到這個倍數以上才出城名；以下只顯示州名與諸侯旗號。 */
export const CITY_NAME_ZOOM = 1.5;

export interface OwnerLike {
    readonly colorHex: string;
    readonly name?: string;
    readonly nationId?: string;
}

/** 州內城的多數持有者；同票取先出現的。沒有具名持有者回 null。 */
export function provinceOwner(cityIds: readonly string[], owners: ReadonlyMap<string, OwnerLike>): OwnerLike | null {
    const count = new Map<string, { n: number; owner: OwnerLike }>();
    for (const id of cityIds) {
        const o = owners.get(id);
        if (!o || !o.name) continue;
        const e = count.get(o.name);
        if (e) e.n++;
        else count.set(o.name, { n: 1, owner: o });
    }
    let best: { n: number; owner: OwnerLike } | null = null;
    for (const e of count.values()) if (!best || e.n > best.n) best = e;
    return best ? best.owner : null;
}

export interface LabelBox {
    x: number;
    y: number;
    readonly w: number;
    readonly h: number;
}

/** 依序放置（中心座標，y 向上）：與已放的重疊就移到它正下方。回傳新座標，不改輸入。 */
export function placeBoxes(boxes: readonly LabelBox[], gap = 2): LabelBox[] {
    const placed: LabelBox[] = [];
    for (const src of boxes) {
        const b: LabelBox = { x: src.x, y: src.y, w: src.w, h: src.h };
        for (let guard = 0; guard < boxes.length; guard++) {
            const hit = placed.find((p) => Math.abs(p.x - b.x) < (p.w + b.w) / 2 && Math.abs(p.y - b.y) < (p.h + b.h) / 2);
            if (!hit) break;
            b.y = hit.y - (hit.h + b.h) / 2 - gap;
        }
        placed.push(b);
    }
    return placed;
}
