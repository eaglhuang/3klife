/**
 * CivilianStreetLayer.ts — 市井大街路人層（P23-N04 接線）
 *
 *  - 在生活層（市井大街）的地面帶上放數位路人（CivilianNpcView，素色半透明底盤）；
 *  - 左右緩步走動，走到邊界就折返，不做逐幀資料、不寫存檔、不說台詞；
 *  - 節點建一次後重用（不每次 new）；位置與尺寸只依傳入的地面矩形與直徑算，不寫死橫式；
 *  - 純函式 civilianStepX 可在 ts-node 直接測。
 *
 * 數值（人數、步速）皆為 provisional，由 PM／美術後續調整。
 */
import { Node } from 'cc';
import { CivilianNpcView } from './CivilianNpcView';

/** 路人層參數（provisional） */
export const CIVILIAN_STREET = {
    count: 6,
    /** 步速：每秒走地面帶寬度的比例 */
    speedRel: 0.035,
    /** 路人中心離地面底緣的高度占直徑的倍數 */
    footRel: 0.6,
} as const;

export interface CivilianBand {
    x: number;
    y: number;
    w: number;
    h: number;
}

/**
 * 單步位移（純函式）：往 dir 方向走 dt 秒，超出左右界就折返。
 * 回傳新的 x 與 dir；x 永遠落在 [band.x, band.x + band.w] 內。
 */
export function civilianStepX(
    x: number,
    dir: 1 | -1,
    dt: number,
    band: CivilianBand,
    speedRel: number = CIVILIAN_STREET.speedRel,
): { x: number; dir: 1 | -1 } {
    const left = band.x;
    const right = band.x + band.w;
    let nx = x + dir * band.w * speedRel * dt;
    let nd: 1 | -1 = dir;
    if (nx >= right) {
        nx = right - (nx - right);
        nd = -1;
    } else if (nx <= left) {
        nx = left + (left - nx);
        nd = 1;
    }
    nx = Math.min(right, Math.max(left, nx));
    return { x: nx, dir: nd };
}

interface Walker {
    view: CivilianNpcView;
    x: number;
    dir: 1 | -1;
}

/** 路人層：建一次，之後只換位置與縮放 */
export class CivilianStreetLayer {
    private readonly walkers: Walker[] = [];
    private band: CivilianBand = { x: 0, y: 0, w: 0, h: 0 };
    private footY = 0;

    private constructor(private readonly node: Node, private readonly diameter: number) {}

    /** 掛到父節點（通常是生活層的世界節點）下；diameter 由外層依排版決定 */
    public static create(
        parent: Node,
        diameter: number,
        count: number = CIVILIAN_STREET.count,
        below: Node | null = null,
    ): CivilianStreetLayer {
        const node = new Node('CivilianStreet');
        parent.addChild(node);
        if (below) node.setSiblingIndex(below.getSiblingIndex());
        const layer = new CivilianStreetLayer(node, diameter);
        for (let i = 0; i < count; i++) {
            const view = new CivilianNpcView(node, diameter);
            view.setIdentity({ kind: 'passerby' });
            layer.walkers.push({ view, x: 0, dir: i % 2 === 0 ? 1 : -1 });
        }
        return layer;
    }

    /** 依地面矩形重新排站位（視窗尺寸變動時呼叫；直徑維持 create 時的值） */
    public place(band: CivilianBand): void {
        this.band = band;
        this.footY = band.y + this.diameter * CIVILIAN_STREET.footRel;
        const n = this.walkers.length;
        this.walkers.forEach((w, i) => {
            w.x = band.x + (band.w * (i + 0.5)) / n;
            w.view.root.setPosition(w.x, this.footY + this.diameter / 2, 0);
        });
    }

    public tick(dt: number): void {
        for (const w of this.walkers) {
            if (!w.view.root.active) continue;
            const s = civilianStepX(w.x, w.dir, dt, this.band);
            w.x = s.x;
            w.dir = s.dir;
            w.view.root.setPosition(w.x, this.footY + this.diameter / 2, 0);
            w.view.tick(dt);
        }
    }

    /** 補位：新增 count 位路人並重排站位（沿用 place 的地面帶）；回傳實際新增數 */
    public addWalkers(count: number): number {
        if (count <= 0) return 0;
        const start = this.walkers.length;
        for (let i = 0; i < count; i++) {
            const view = new CivilianNpcView(this.node, this.diameter);
            view.setIdentity({ kind: 'passerby' });
            this.walkers.push({ view, x: 0, dir: (start + i) % 2 === 0 ? 1 : -1 });
        }
        this.place(this.band);
        return count;
    }

    /** 依時段人潮設定可見路人數：不足就補建，多的隱藏（節點重用，不銷毀）；回傳實際可見數 */
    public setCrowd(target: number): number {
        const want = Math.max(0, Math.floor(target));
        if (this.walkers.length < want) this.addWalkers(want - this.walkers.length);
        this.walkers.forEach((w, i) => { w.view.root.active = i < want; });
        return want;
    }

    /** 畫面上可見的路人數（驗收與除錯用） */
    public visibleCount(): number {
        return this.walkers.filter((w) => w.view.root.active).length;
    }

    public setVisible(visible: boolean): void {
        this.node.active = visible;
    }

    public destroy(): void {
        this.node.destroy();
    }
}
