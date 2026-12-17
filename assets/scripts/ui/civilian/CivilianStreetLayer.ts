/**
 * CivilianStreetLayer.ts — 市井大街路人層（P23-N04 接線）
 *
 *  - 在市井大街的地面帶上放幾位路人（Q 頭圖＋腳下影子），左右前後分散站；沒有 Q 頭圖的職業不出現；
 *  - 在自己那一段路左右緩步走動，走到邊界就折返，不做逐幀資料、不寫存檔；說話由 PasserbyTalkLayer 負責；
 *  - 節點建一次後重用；換時段會換一批人上街；位置與尺寸只依傳入的地面矩形與直徑算；
 *  - 純函式 civilianStepX 可在 ts-node 直接測。
 *
 * 數值（人數、步速）皆為 provisional，由 PM／美術後續調整。
 */
import { Color, Graphics, Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { civilianScaleAt } from './CivilianNpcView';
import { pickPassersby } from './PasserbyTalkModel';
import type { Passerby, TalkRect } from './PasserbyTalkModel';

/** 路人層參數（provisional） */
export const CIVILIAN_STREET = {
    /** 步速：每秒走地面帶寬度的比例 */
    speedRel: 0.035,
    /** 中心離地面底緣的高度占直徑的倍數（LifeStreetCivilianLayer 用） */
    footRel: 0.6,
    /** 只在自己的位置左右這麼遠之內走動（占地面帶寬度的比例） */
    roamRel: 0.05,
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

/** 路人 Q 頭圖的來源：有圖才呼叫 ready；release 後不再呼叫 */
export interface PasserbyArtSource {
    load(occupation: string, ready: (frame: SpriteFrame) => void): void;
    release(occupation: string): void;
}

interface Walker {
    who: Passerby;
    root: Node;
    body: Node;
    avatar: Sprite;
    shadow: Graphics;
    x: number;
    dir: 1 | -1;
    talking: boolean;
    elapsed: number;
}

function uiNode(name: string, parent: Node): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D; // 預設圖層會畫在大街底圖後面，看不到
    n.addComponent(UITransform);
    parent.addChild(n);
    return n;
}

/** 路人層：每位路人的節點第一次上街才建，之後重用 */
export class CivilianStreetLayer {
    private readonly walkers = new Map<number, Walker>();
    /** 這個時段站在街上的人；圖還沒到的也在內，但不顯示 */
    private picked: Passerby[] = [];
    private band: CivilianBand = { x: 0, y: 0, w: 0, h: 0 };
    private diameter = 0;
    private depthRel: readonly number[] = [0, 1];
    private visible = false;

    private constructor(
        private readonly node: Node,
        private readonly people: readonly Passerby[],
        private readonly art: PasserbyArtSource,
    ) {}

    /** 掛到父節點（通常是生活層的世界節點）下，排在 below 底下；預設隱藏，setVisible(true) 才載圖 */
    public static create(parent: Node, people: readonly Passerby[], art: PasserbyArtSource, below: Node | null = null): CivilianStreetLayer {
        const node = uiNode('CivilianStreet', parent);
        if (below) node.setSiblingIndex(below.getSiblingIndex());
        node.active = false;
        return new CivilianStreetLayer(node, people, art);
    }

    /** 依地面矩形與路人大小重新排站位；depthRel＝腳底落在地面帶高度的哪一段。視窗或版面變動時呼叫 */
    public place(band: CivilianBand, diameter: number, depthRel: readonly number[]): void {
        this.depthRel = depthRel;
        this.band = band;
        this.diameter = diameter;
        this.walkers.forEach((w) => this.seat(w));
    }

    private seat(w: Walker): void {
        const d = this.diameter;
        w.x = this.band.x + this.band.w * w.who.home;
        w.body.getComponent(UITransform)!.setContentSize(d, d);
        w.shadow.clear();
        w.shadow.fillColor = new Color(0, 0, 0, 70);
        w.shadow.ellipse(0, -d / 2, d * 0.36, d * 0.09);
        w.shadow.fill();
        this.move(w);
    }

    private move(w: Walker): void {
        w.root.setPosition(w.x, this.footOf(w.who) + this.diameter / 2, 0);
    }

    private footOf(who: Passerby): number {
        const [from, to] = this.depthRel;
        return this.band.y + this.band.h * (from + (to - from) * who.depth);
    }

    /** 這位路人走動的那一小段路 */
    private roam(who: Passerby): CivilianBand {
        const b = this.band;
        const left = Math.max(b.x + this.diameter / 2, b.x + b.w * (who.home - CIVILIAN_STREET.roamRel));
        const right = Math.min(b.x + b.w - this.diameter / 2, b.x + b.w * (who.home + CIVILIAN_STREET.roamRel));
        return { x: left, y: b.y, w: Math.max(0, right - left), h: b.h };
    }

    public tick(dt: number): void {
        if (!this.visible) return;
        this.walkers.forEach((w) => {
            if (!w.root.active) return;
            w.elapsed += dt;
            const [sx, sy] = civilianScaleAt(w.elapsed);
            w.body.setScale(sx, sy, 1);
            if (w.talking) return;
            const road = this.roam(w.who);
            const s = civilianStepX(w.x, w.dir, dt, road, road.w > 0 ? (CIVILIAN_STREET.speedRel * this.band.w) / road.w : 0);
            w.x = s.x;
            w.dir = s.dir;
            this.move(w);
        });
    }

    /** 依時段選人上街：最多 count 位、分散站；seq 變了就換一批。下街的人釋放圖 */
    public setCrowd(count: number, seq: number): void {
        const next = pickPassersby(this.people, count, seq);
        for (const p of this.picked) if (!next.includes(p)) this.leave(p);
        this.picked = next;
        if (this.visible) this.showPicked();
    }

    private showPicked(): void {
        for (const who of this.picked) {
            if (this.walkers.get(who.index)?.root.active) continue;
            this.art.load(who.occupation, (frame) => {
                if (!this.visible || !this.picked.includes(who)) return;
                const w = this.walkers.get(who.index) ?? this.build(who);
                w.avatar.spriteFrame = frame;
                w.talking = false;
                w.root.active = true;
                this.seat(w);
            });
        }
    }

    private leave(who: Passerby): void {
        const w = this.walkers.get(who.index);
        if (w) {
            w.root.active = false;
            w.avatar.spriteFrame = null;
        }
        this.art.release(who.occupation);
    }

    private build(who: Passerby): Walker {
        const root = uiNode('Passerby', this.node);
        const shadow = uiNode('Shadow', root).addComponent(Graphics);
        const body = uiNode('Body', root);
        const avatar = body.addComponent(Sprite);
        avatar.sizeMode = Sprite.SizeMode.CUSTOM;
        const w: Walker = { who, root, body, avatar, shadow, x: 0, dir: who.index % 2 === 0 ? 1 : -1, talking: false, elapsed: who.depth };
        this.walkers.set(who.index, w);
        // 站得越靠前（越低）的人疊在越上面
        Array.from(this.walkers.values()).sort((a, b) => b.who.depth - a.who.depth).forEach((e, i) => e.root.setSiblingIndex(i));
        return w;
    }

    /** 畫面上可見的路人數（驗收與除錯用） */
    public visibleCount(): number { return this.shownIndexes().length; }

    public shownIndexes(): number[] {
        return this.picked.map((p) => p.index).filter((i) => this.isShown(i));
    }

    public isShown(index: number): boolean {
        return this.visible && !!this.walkers.get(index)?.root.active;
    }

    public person(index: number): Passerby | undefined { return this.people[index]; }

    /** 說話時停下腳步 */
    public setTalking(index: number, on: boolean): void {
        const w = this.walkers.get(index);
        if (w) w.talking = on;
    }

    /** 第 index 位路人目前佔的方框（與父節點同座標） */
    public rectOf(index: number): TalkRect {
        const d = this.diameter;
        const w = this.walkers.get(index);
        return w ? { x: w.x - d / 2, y: this.footOf(w.who), w: d, h: d } : { x: 0, y: 0, w: 0, h: 0 };
    }

    /** 點到哪一位；範圍放大到直徑的 1.4 倍，手指好點。沒點到回 -1 */
    public hitTest(x: number, y: number): number {
        let best = -1;
        let bestD = this.diameter * 0.7;
        for (const i of this.shownIndexes()) {
            const r = this.rectOf(i);
            const d = Math.max(Math.abs(x - r.x - r.w / 2), Math.abs(y - r.y - r.h / 2));
            if (d <= bestD) { best = i; bestD = d; }
        }
        return best;
    }

    /** 進出大街：進來才載圖，離開全部釋放 */
    public setVisible(visible: boolean): void {
        if (visible === this.visible) return;
        this.visible = visible;
        this.node.active = visible;
        if (visible) this.showPicked();
        else for (const p of this.picked) this.leave(p);
    }

    /** 場景銷毀時呼叫：節點由父節點一起清，這裡只還圖 */
    public dispose(): void { this.setVisible(false); }
}
