/**
 * CivilianStreetLayer.ts — 市井大街路人層（P23-N04 接線）
 *
 *  - 在生活層（市井大街）的地面帶上放數位路人（CivilianNpcView）；只放有現成 Q 圖的，圖沒載到不出現；
 *  - 在自己那一段路左右緩步走動，走到邊界就折返，不做逐幀資料、不寫存檔；說話由 PasserbyTalkLayer 負責；
 *  - 節點建一次後重用（不每次 new）；位置與尺寸只依傳入的地面矩形與直徑算，不寫死橫式；
 *  - 純函式 civilianStepX 可在 ts-node 直接測。
 *
 * 數值（人數、步速）皆為 provisional，由 PM／美術後續調整。
 */
import { Color, Layers, Node, resources, SpriteFrame, Texture2D } from 'cc';
import { CivilianNpcView } from './CivilianNpcView';
import { passerbyHome01, rectsOverlap } from './PasserbyTalkModel';
import type { TalkRect } from './PasserbyTalkModel';
import { bigHeadSize } from '../life/LifeStreetStyle';
import type { MiniStageActor } from '../life/cocos/LifeMiniPlayer';

/** 路人層參數（provisional） */
export const CIVILIAN_STREET = {
    count: 6,
    /** 同一畫面路人上限（直拿 6、橫拿 8；多了會壓住武將與店名） */
    maxVisiblePortrait: 6,
    maxVisibleLandscape: 8,
    /** 無名路人保留名額（直 2、橫 3）：街坊不可把這幾位占滿，路面點不夠時也先留 */
    reservePortrait: 2,
    reserveLandscape: 3,
    /**
     * 路人大頭直徑＝bigHeadSize 的這個比例。武將畫面上的圓框約為 bigHeadSize × 1.06～1.12
     * （描邊與節點縮放，實拍直 70、橫 32），所以這樣是武將的 0.87～0.93 倍。
     */
    headRel: 0.98,
    /** 步速：每秒走地面帶寬度的比例 */
    speedRel: 0.035,
    /** 路人中心離地面底緣的高度占直徑的倍數 */
    footRel: 0.6,
    /** 只在自己的位置左右這麼遠之內走動（占地面帶寬度的比例） */
    roamRel: 0.12,
    /** 前後站三排，每排差這麼多個直徑，才不會排成一直線 */
    laneRel: 0.55,
} as const;

/** 路人頭像直徑：跟著武將大頭走（直拿、橫拿同一比例） */
export function passerbyDiameter(_viewW: number, viewH: number): number {
    return CIVILIAN_STREET.headRel * bigHeadSize(viewH);
}

/** 依畫面方向的路人上限（純函式）：橫拿（寬 > 高）8 位，直拿 6 位 */
export function passerbyMaxVisible(viewW: number, viewH: number): number {
    return viewW > viewH ? CIVILIAN_STREET.maxVisibleLandscape : CIVILIAN_STREET.maxVisiblePortrait;
}

/** 無名路人保留名額（純函式）：橫拿 3、直拿 2 */
export function passerbyReserve(viewW: number, viewH: number): number {
    return viewW > viewH ? CIVILIAN_STREET.reserveLandscape : CIVILIAN_STREET.reservePortrait;
}

/** 街坊人數上限（純函式）：同畫面上限扣掉路人保留名額（直 4、橫 5） */
export function residentCrowdCap(viewW: number, viewH: number): number {
    return Math.max(0, passerbyMaxVisible(viewW, viewH) - passerbyReserve(viewW, viewH));
}

/** 同畫面路人人數（純函式）：目標人數取整、不為負、不超過 cap */
export function passerbyCrowdCap(target: number, cap: number): number {
    if (!Number.isFinite(target)) return 0;
    return Math.max(0, Math.min(cap, Math.floor(target)));
}

/**
 * 路人落點（純函式）：從 homeX 起，若與任一避讓框（武將、店名等）重疊，就往左右找最近的不重疊位置。
 * 找不到就回 homeX（不硬擠到帶外）。x 永遠落在 band 內。
 */
export function passerbySeatX(homeX: number, d: number, footY: number, band: CivilianBand, avoid: readonly TalkRect[]): number {
    const freeAt = (x: number): boolean => !avoid.some((r) => rectsOverlap({ x: x - d / 2, y: footY, w: d, h: d }, r));
    const inBand = (x: number): boolean => x - d / 2 >= band.x && x + d / 2 <= band.x + band.w;
    if (freeAt(homeX) || avoid.length === 0) return homeX;
    for (let k = 1; k <= 40; k++) {
        const right = homeX + k * d * 0.5;
        const left = homeX - k * d * 0.5;
        if (inBand(right) && freeAt(right)) return right;
        if (inBand(left) && freeAt(left)) return left;
    }
    return homeX;
}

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
    /** 固定位置（0～1） */
    home: number;
    /** 站第幾排（0～2，越大越靠後） */
    lane: number;
    talking: boolean;
    /** 正在演小片段：停下腳步，位置與縮放交給播放器 */
    acting: boolean;
    /** Q 圖檔名；null＝沒有現成圖，永遠不出現 */
    art: string | null;
    /** 這個時段人潮輪到他 */
    wanted: boolean;
    /** Q 圖已換上 */
    ready: boolean;
    /** 指定落點（腳底）；null＝沒指定，照地面帶排 */
    spot: { x: number; y: number } | null;
}

/** 把節點與子孫都放到畫面用的圖層；預設圖層會畫在大街底圖後面，看不到 */
function toUiLayer(node: Node): void {
    node.layer = Layers.Enum.UI_2D;
    for (const c of node.children) toUiLayer(c);
}

/** 路人層：建一次，之後只換位置與縮放 */
export class CivilianStreetLayer {
    private readonly walkers: Walker[] = [];
    private band: CivilianBand = { x: 0, y: 0, w: 0, h: 0 };
    private footY = 0;
    private laneStep = 0;
    /** 落點要避開的框（武將、店名等；與 band 同一座標） */
    private avoid: TalkRect[] = [];
    /** 目前方向的人數上限，與最近一次設定的目標人數 */
    private cap: number = CIVILIAN_STREET.maxVisibleLandscape;
    private lastTarget = 0;
    /** 指定落點與左右走動量；null＝沒指定 */
    private spots: readonly { x: number; y: number }[] | null = null;
    private spotRoam = 0;
    /** 這位此刻不能上場（例：街上有未成年街坊時的醉漢、歌女） */
    public blocked: (index: number) => boolean = () => false;

    private constructor(
        private readonly node: Node,
        private diameter: number,
        private readonly glyphOf: (index: number) => string,
        private readonly avatarPathOf: (index: number) => string | null,
        private readonly ring: Color | null,
    ) {}

    /** 畫面尺寸變了（直橫切換）：直徑跟著換 */
    private resize(diameter: number): void {
        if (Math.abs(diameter - this.diameter) < 0.5) return;
        this.diameter = diameter;
        for (const w of this.walkers) w.view.resize(diameter);
    }

    /** 掛到父節點（通常是生活層的世界節點）下；diameter 由外層依排版決定 */
    public static create(
        parent: Node,
        diameter: number,
        count: number = CIVILIAN_STREET.count,
        below: Node | null = null,
        glyphOf: (index: number) => string = () => '',
        avatarPathOf: (index: number) => string | null = () => null,
        ring: Color | null = null,
    ): CivilianStreetLayer {
        const node = new Node('CivilianStreet');
        parent.addChild(node);
        if (below) node.setSiblingIndex(below.getSiblingIndex());
        const layer = new CivilianStreetLayer(node, diameter, glyphOf, avatarPathOf, ring);
        node.layer = Layers.Enum.UI_2D;
        layer.addWalkers(count);
        return layer;
    }

    /**
     * 依地面矩形重新排站位（視窗尺寸變動時呼叫；直徑維持 create 時的值）。
     * inside＝band 是腳能站的帶，三排都排在帶內（長街用）。
     */
    public place(band: CivilianBand, inside = false, diameter = this.diameter, avoid: TalkRect[] = []): void {
        this.resize(diameter);
        this.spots = null;
        for (const w of this.walkers) w.spot = null;
        this.band = band;
        this.avoid = avoid;
        this.footY = inside ? band.y : band.y + this.diameter * CIVILIAN_STREET.footRel;
        this.laneStep = inside ? band.h / 2 : this.diameter * CIVILIAN_STREET.laneRel;
        for (const w of this.walkers) this.seat(w);
        // 直橫切換或重排後，人數仍依最近一次的目標與上限
        this.setCrowd(this.lastTarget);
    }

    /** 指定落點排位：第 n 位上場的人站第 n 個落點，只在 roam 內走動；落點不夠的不上場 */
    public placeAt(spots: readonly { x: number; y: number }[], diameter: number, roam: number): void {
        this.resize(diameter);
        this.spots = spots;
        this.spotRoam = roam;
        this.setCrowd(this.lastTarget);
    }

    private reseat(): void {
        const spots = this.spots;
        if (!spots) return;
        let n = 0;
        for (const w of this.walkers) {
            if (!w.wanted) continue;
            const s = spots[n++] ?? null;
            if (!s) { w.wanted = false; w.view.root.active = false; w.spot = null; continue; }
            if (w.spot && w.spot.x === s.x && w.spot.y === s.y) continue;
            w.spot = s;
            w.x = s.x;
            w.view.root.setPosition(w.x, s.y + this.diameter / 2, 0);
        }
    }

    /** 畫面方向變了：換人數上限（直拿 6、橫拿 8） */
    public setMaxVisible(cap: number): void {
        this.cap = cap;
    }

    private seat(w: Walker): void {
        w.x = passerbySeatX(this.band.x + this.band.w * w.home, this.diameter, this.footOf(w), this.band, this.avoid);
        w.view.root.setPosition(w.x, this.footOf(w) + this.diameter / 2, 0);
    }

    private footOf(w: Walker): number {
        if (w.spot) return w.spot.y;
        return this.footY + w.lane * this.laneStep;
    }

    /** 這位路人走動的那一段路 */
    private roam(w: Walker): CivilianBand {
        const b = this.band;
        if (w.spot) return { x: w.spot.x - this.spotRoam, y: w.spot.y, w: this.spotRoam * 2, h: 0 };
        const left = Math.max(b.x, b.x + b.w * (w.home - CIVILIAN_STREET.roamRel));
        const right = Math.min(b.x + b.w, b.x + b.w * (w.home + CIVILIAN_STREET.roamRel));
        return { x: left, y: b.y, w: right - left, h: b.h };
    }

    /** Q 頭素材：有對應且讀得到才讓他出現 */
    private loadAvatar(w: Walker, path: string | null): void {
        const view = w.view;
        if (!path) return;
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !view.root.isValid) return;
            tex.addRef();
            view.root.once(Node.EventType.NODE_DESTROYED, () => { tex.decRef(); });
            const frame = new SpriteFrame();
            frame.texture = tex;
            view.setAvatar(frame);
            w.ready = true;
            view.root.active = w.wanted;
        });
    }

    public tick(dt: number): void {
        for (const w of this.walkers) {
            if (!w.view.root.active || w.acting) continue;
            if (w.talking) { w.view.tick(dt); continue; }
            const road = this.roam(w);
            const s = civilianStepX(w.x, w.dir, dt, road, road.w > 0 ? (CIVILIAN_STREET.speedRel * this.band.w) / road.w : 0);
            w.x = s.x;
            w.dir = s.dir;
            w.view.root.setPosition(w.x, this.footOf(w) + this.diameter / 2, 0);
            w.view.tick(dt);
        }
    }

    /** 補位：新增 count 位路人（原本的人不動）；回傳實際新增數 */
    public addWalkers(count: number): number {
        if (count <= 0) return 0;
        const start = this.walkers.length;
        for (let i = 0; i < count; i++) {
            const view = new CivilianNpcView(this.node, this.diameter, this.ring);
            view.setIdentity({ kind: 'passerby', glyph: this.glyphOf(start + i) });
            const path = this.avatarPathOf(start + i);
            toUiLayer(view.root);
            view.root.active = false;
            const art = path ? path.split('/').slice(-2)[0] : null;
            const w: Walker = { view, x: 0, dir: (start + i) % 2 === 0 ? 1 : -1, home: passerbyHome01(start + i), lane: (start + i) % 3, talking: false, acting: false, art, wanted: !!art, ready: false, spot: null };
            this.walkers.push(w);
            this.seat(w);
            this.loadAvatar(w, path);
        }
        return count;
    }

    /** 依時段人潮設定路人數（只算有圖的）：不足就補建，多的隱藏（節點重用，不銷毀）；回傳輪到的人數 */
    public setCrowd(target: number): number {
        this.lastTarget = target;
        const want = passerbyCrowdCap(target, this.cap);
        let n = 0;
        // 有些位置沒有圖，往後多補幾位；上限避免全都沒圖時一直補
        for (let i = 0; i < this.walkers.length || (n < want && i < want * 3 + 6); i++) {
            if (i >= this.walkers.length) this.addWalkers(1);
            const w = this.walkers[i];
            w.wanted = !!w.art && n < want && !this.blocked(i);
            if (w.wanted) n++;
            w.view.root.active = w.wanted && w.ready;
        }
        this.reseat();
        return n;
    }

    /** 第 index 位的節點（掛名字牌用） */
    public nodeOf(index: number): Node | null {
        return this.walkers[index]?.view.root ?? null;
    }

    /** 第 index 位路人用的 Q 圖檔名 */
    public artOf(index: number): string | null {
        return this.walkers[index]?.art ?? null;
    }

    /** 畫面上可見的路人數（驗收與除錯用） */
    public visibleCount(): number {
        return this.walkers.filter((w) => w.view.root.active).length;
    }

    public shownIndexes(): number[] {
        return this.walkers.map((_, i) => i).filter((i) => this.isShown(i));
    }

    public isShown(index: number): boolean {
        return this.node.active && !!this.walkers[index]?.view.root.active;
    }

    /** 說話時停下腳步 */
    public setTalking(index: number, on: boolean): void {
        const w = this.walkers[index];
        if (w) w.talking = on;
    }

    public isBusy(index: number): boolean {
        const w = this.walkers[index];
        return !!w && (w.talking || w.acting);
    }

    public isTalking(index: number): boolean {
        return !!this.walkers[index]?.talking;
    }

    public setActing(index: number, on: boolean): void {
        const w = this.walkers[index];
        if (!w) return;
        w.acting = on;
        if (on) w.view.rest();
    }

    /** 給小互動播放器用的演員；pose 為 null 代表回原位 */
    public stageActor(index: number): MiniStageActor | null {
        const w = this.walkers[index];
        if (!w) return null;
        const d = this.diameter;
        return {
            bubbleAt: () => (w.view.root.isValid ? { node: w.view.root, topY: d / 2 + 2, size: Math.max(24, Math.round(d * 0.75)) } : null),
            pose: (pose, facing) => {
                if (!w.view.root.isValid) return;
                const x = w.x + (pose ? pose.dx * d * 0.6 * facing : 0);
                w.view.root.setPosition(x, this.footOf(w) + d / 2 + (pose ? pose.dy * d : 0), 0);
                w.view.root.setScale(pose ? pose.sx : 1, pose ? pose.sy : 1, 1);
                w.view.setFlip(!!pose && (pose.away ? -facing : facing) < 0);
            },
        };
    }

    /** 第 index 位路人目前佔的方框（與父節點同座標） */
    public rectOf(index: number): TalkRect {
        const d = this.diameter;
        const w = this.walkers[index];
        return w ? { x: w.x - d / 2, y: this.footOf(w), w: d, h: d } : { x: 0, y: this.footY, w: d, h: d };
    }

    /** 點到哪一位；範圍放大到直徑的 1.6 倍，手指好點。沒點到回 -1 */
    public hitTest(x: number, y: number): number {
        let best = -1;
        let bestD = this.diameter * 0.8;
        this.walkers.forEach((w, i) => {
            if (!this.isShown(i)) return;
            const d = Math.max(Math.abs(x - w.x), Math.abs(y - this.footOf(w) - this.diameter / 2));
            if (d <= bestD) { best = i; bestD = d; }
        });
        return best;
    }

    public setVisible(visible: boolean): void {
        this.node.active = visible;
    }

    public destroy(): void {
        this.node.destroy();
    }
}
