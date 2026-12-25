/**
 * SeasonParadeEventShow — 大地圖事件特寫的畫面（PROG-2-12782；分鏡第 2～6 步）。
 *
 * 一次只有一個焦點：換步時上一步的元素先縮小淡出，下一步的才出場。步驟順序與計時在 core/world/EventShowSteps。
 * 只畫呼叫端給的資料；沒有的（頭像、台詞、印章）就不畫。文字用描邊字，不加底板。
 * 螢幕元素掛在 ui（以「點」為單位），路線、城旗、印章、壓暗掛在 world（地圖內容座標，每幀反向抵銷地圖縮放）。
 */
import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { destroyAlive, isAlive } from '../../core/world/SafeTeardown';
import type { EventShowStepId } from '../../core/world/EventShowSteps';

export interface EventShowPoint { x: number; y: number }

export interface EventShowCast {
    name: string;
    /** 立繪用的武將 id；部族、玩家等沒有立繪的為 null */
    generalId: string | null;
    /** 一句話；資料沒有就是 '' */
    line: string;
}

export interface EventShowScene {
    date: string;
    title: string;
    actor: EventShowCast | null;
    opponent: EventShowCast | null;
    from: EventShowPoint | null;
    to: EventShowPoint;
    routeColor: Color;
    /** 換城旗的新舊顏色；不換主為 null */
    flag: { from: Color | null; to: Color } | null;
    stamp: string;
    resultLine: string;
}

export interface EventShowViewHost {
    ui: Node;
    world: Node;
    /** 畫面大小（設計單位）與每點的設計單位 */
    W: number;
    H: number;
    u: number;
    mapScale(): number;
    /** 地圖內容的長寬總和，壓暗要蓋滿 */
    mapSpan: number;
    portrait?(generalId: string): Promise<SpriteFrame | null>;
}

/** 上一步元素淡出、下一步出場的毫秒 */
const SWAP_MS = 300;
const MARCH_MS = 1700;
const SHAKE_MS = 260;
const CREAM = new Color(255, 244, 220, 255);
const GOLD = new Color(255, 222, 140, 255);
const EDGE = new Color(28, 18, 10, 255);
const RED = new Color(196, 40, 30, 255);

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function mk(parent: Node, name: string): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform);
    parent.addChild(n);
    return n;
}

function fade(n: Node, a: number): void {
    (n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity)).opacity = Math.round(255 * clamp01(a));
}

/** 描邊字；maxW > 0 時太長就縮小 */
function text(parent: Node, name: string, value: string, size: number, x: number, y: number, color: Color, maxW: number): Node {
    const n = mk(parent, name);
    const l = n.addComponent(Label);
    l.string = value;
    l.fontSize = size;
    l.lineHeight = size + 6;
    l.color = color;
    l.enableOutline = true;
    l.outlineColor = EDGE;
    l.outlineWidth = 3;
    if (maxW > 0) {
        n.getComponent(UITransform)!.setContentSize(maxW, size + 10);
        l.overflow = Label.Overflow.SHRINK;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
    }
    n.setPosition(x, y, 0);
    return n;
}

export class SeasonParadeEventShow {
    private readonly _host: EventShowViewHost;
    private readonly _scene: EventShowScene;
    private readonly _screen: Node;
    private readonly _map: Node;
    private readonly _dim: Graphics;
    private _step: EventShowStepId | null = null;
    /** 目前這一步的元素，與正在退場的上一步元素 */
    private _focus: Node[] = [];
    private _leaving: Node[] = [];
    private _route: Graphics | null = null;
    private _flagGfx: Graphics | null = null;
    private _actorNode: Node | null = null;
    private _marks: Node[] = [];
    /** 出現過行軍後，下一步抵達時震一下 */
    private _shake = false;

    constructor(host: EventShowViewHost, scene: EventShowScene) {
        this._host = host;
        this._scene = scene;
        this._map = mk(host.world, 'event_show_map');
        this._dim = mk(this._map, 'dim').addComponent(Graphics);
        this._screen = mk(host.ui, 'event_show');
        this._screen.setScale(host.u, host.u, 1);
    }

    enter(step: EventShowStepId): void {
        destroyAlive(this._leaving);
        this._leaving = this._focus;
        this._focus = [];
        this._marks = [];
        this._route = null;
        this._flagGfx = null;
        this._actorNode = null;
        this._shake = this._step === 'march';
        this._step = step;
        const s = this._scene;
        const W = this._host.W / this._host.u;
        const H = this._host.H / this._host.u;
        const wide = Math.max(120, W - 32);
        if (step === 'push') {
            const g = this._group('title');
            text(g, 'date', s.date, 17, 0, H * 0.3 + 34, GOLD, wide);
            text(g, 'title', s.title, 32, 0, H * 0.3, CREAM, wide);
        } else if (step === 'firstActor' && s.actor) {
            this._actorNode = this._cast('actor', s.actor, W > H ? W * 0.22 : W * 0.18, W, H);
        } else if (step === 'march' && s.from) {
            const n = mk(this._map, 'route');
            this._focus.push(n);
            this._route = n.addComponent(Graphics);
        } else if (step === 'opponent' && s.opponent) {
            this._cast('opponent', s.opponent, W > H ? -W * 0.22 : -W * 0.18, W, H);
        } else if (step === 'result') {
            if (s.flag) {
                const n = mk(this._map, 'flag');
                this._focus.push(n);
                this._marks.push(n);
                this._flagGfx = n.addComponent(Graphics);
            }
            if (s.stamp) {
                const n = mk(this._map, 'stamp');
                this._focus.push(n);
                this._marks.push(n);
                const g = n.addComponent(Graphics);
                g.strokeColor = RED;
                g.lineWidth = 4;
                const w = Math.max(96, s.stamp.length * 34 + 28);
                g.ellipse(0, -62, w / 2, 30);
                g.stroke();
                text(n, 'stamp_text', s.stamp, 30, 0, -62, RED, 0);
            }
            const g = this._group('result_line');
            text(g, 'line', s.resultLine, 17, 0, -H * 0.24, CREAM, wide);
        }
    }

    /** elapsed：這一步已經過的毫秒；push：推鏡進度 0..1 */
    update(elapsed: number, push: number): void {
        const out = clamp01(elapsed / SWAP_MS);
        for (const n of this._leaving) {
            if (!isAlive(n)) continue;
            fade(n, 1 - out);
            if (n.parent === this._screen) n.setScale(1 - 0.3 * out, 1 - 0.3 * out, 1);
        }
        if (out >= 1 && this._leaving.length > 0) {
            destroyAlive(this._leaving);
            this._leaving = [];
        }
        const wait = this._leaving.length > 0 || this._shake ? SWAP_MS : 0;
        const inn = clamp01((elapsed - wait) / SWAP_MS);
        for (const n of this._focus) if (isAlive(n)) fade(n, inn);

        const k = 1 / Math.max(0.01, this._host.mapScale());
        const m = this._host.u * k;
        this._drawDim(push, k);
        // 立繪從城上浮起
        if (this._actorNode) this._actorNode.setPosition(0, -40 * (1 - inn), 0);
        if (this._route) this._drawRoute(clamp01((elapsed - wait) / MARCH_MS), m);
        for (const n of this._marks) {
            // 印章蓋下：由大縮到正常
            const press = n.name === 'stamp' ? 1 + 0.6 * (1 - inn) : 1;
            n.setScale(m * press, m * press, 1);
            n.setPosition(this._scene.to.x, this._scene.to.y, 0);
        }
        if (this._flagGfx) this._drawFlag(elapsed >= SWAP_MS + 400);
        const shaking = this._shake && elapsed < SHAKE_MS;
        const dx = shaking ? Math.sin(elapsed / 18) * 8 * this._host.u * (1 - elapsed / SHAKE_MS) : 0;
        this._screen.setPosition(dx, 0, 0);
    }

    destroy(): void {
        destroyAlive([this._screen, this._map]);
        this._focus = [];
        this._leaving = [];
        this._marks = [];
        this._route = null;
        this._flagGfx = null;
        this._actorNode = null;
    }

    private _group(name: string): Node {
        const n = mk(this._screen, name);
        fade(n, 0);
        this._focus.push(n);
        return n;
    }

    /** 立繪＋名字＋一句話；回傳立繪與名字的節點（浮起用） */
    private _cast(name: string, cast: EventShowCast, x: number, W: number, H: number): Node {
        const g = this._group(name);
        const body = mk(g, 'body');
        const size = Math.min(H * 0.38, W * 0.8);
        const cy = H * 0.1;
        text(body, 'name', cast.name, 20, x, cy - size / 2 - 14, GOLD, 0);
        if (cast.line) text(g, 'line', cast.line, 18, 0, -H * 0.26, CREAM, Math.max(120, W - 32));
        const load = this._host.portrait;
        if (cast.generalId && load) {
            const face = mk(body, 'portrait');
            face.setPosition(x, cy, 0);
            const sp = face.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            face.getComponent(UITransform)!.setContentSize(0, 0);
            load(cast.generalId).then((frame) => {
                if (!frame || !isAlive(face)) return;
                const o = frame.originalSize;
                const ratio = o && o.height > 0 ? o.width / o.height : 1;
                sp.spriteFrame = frame;
                face.getComponent(UITransform)!.setContentSize(size * ratio, size);
            }).catch(() => { /* 缺圖就只留名字與台詞 */ });
        }
        return body;
    }

    /** 事發地以外壓暗（由內到外疊三圈） */
    private _drawDim(push: number, k: number): void {
        const g = this._dim;
        g.clear();
        if (push <= 0) return;
        const span = this._host.mapSpan;
        const r = Math.min(this._host.W, this._host.H) * 0.3 * k;
        for (let i = 0; i < 3; i++) {
            const inner = r + i * 18 * this._host.u * k;
            g.strokeColor = new Color(12, 8, 6, Math.round(55 * push));
            g.lineWidth = span;
            g.circle(this._scene.to.x, this._scene.to.y, inner + span / 2);
            g.stroke();
        }
    }

    /** 由起點畫到目的地的虛點路線與箭頭 */
    private _drawRoute(progress: number, m: number): void {
        const g = this._route!;
        const a = this._scene.from!;
        const b = this._scene.to;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        g.clear();
        g.fillColor = this._scene.routeColor;
        g.strokeColor = CREAM;
        g.lineWidth = 1.5 * m;
        const gap = 12 * m;
        for (let d = 0; d < len * progress; d += gap) {
            g.circle(a.x + ux * d, a.y + uy * d, 4 * m);
            g.fill();
            g.stroke();
        }
        const hx = a.x + dx * progress;
        const hy = a.y + dy * progress;
        const h = 16 * m;
        g.moveTo(hx, hy);
        g.lineTo(hx - ux * h - uy * h * 0.6, hy - uy * h + ux * h * 0.6);
        g.lineTo(hx - ux * h + uy * h * 0.6, hy - uy * h - ux * h * 0.6);
        g.close();
        g.fill();
        g.stroke();
    }

    /** 城旗：先舊色（沒有舊色直接新色），過一下換成新色 */
    private _drawFlag(changed: boolean): void {
        const flag = this._scene.flag!;
        const g = this._flagGfx!;
        g.clear();
        g.fillColor = EDGE;
        g.rect(-2, -10, 4, 56);
        g.fill();
        g.fillColor = changed || !flag.from ? flag.to : flag.from;
        g.moveTo(2, 46);
        g.lineTo(40, 36);
        g.lineTo(2, 24);
        g.close();
        g.fill();
    }
}
