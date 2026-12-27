/**
 * SeasonParadeEventShow — 大地圖事件特寫的畫面（PROG-2-12782；分鏡第 2～8 步）。
 *
 * 一次只有一個焦點：換步時上一步的元素先縮小淡出，下一步的才出場。步驟順序與計時在 core/world/EventShowSteps。
 * 只畫呼叫端給的資料；沒有的（頭像、台詞、印章）就不畫。文字用描邊字；說明面板與章節軸用既有寶藍琉璃貼圖，缺圖就只剩字。
 * 螢幕元素掛在 ui（以「點」為單位），路線、城旗、印章、壓暗掛在 world（地圖內容座標，每幀反向抵銷地圖縮放）。
 */
import { Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { borrowInto } from '../core/AvatarBorrows';
import type { BorrowedPortrait } from '../core/GeneralAvatarLoader';
import { destroyAlive, isAlive } from '../../core/world/SafeTeardown';
import type { EventShowStepId } from '../../core/world/EventShowSteps';
import { eventPanelLayout } from '../../core/world/EventShowPanelLayout';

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
    /** 起因（面板第一行）；還沒有就不顯示那行 */
    cause?: string;
    /** 說明面板：字行與影響圖示（結果步才知道的整州易主由呼叫端補進來）；面板最多顯示三行，起因排最前 */
    lines: string[];
    icons: { mark: string; caption: string }[];
    /** 章節軸：本季這批特寫事件；done＝演過與本件（打勾） */
    chapters: { label: string; done: boolean }[];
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
    portrait?(generalId: string): Promise<BorrowedPortrait | null>;
    /** 既有貼圖；inset 為九宮格邊距（像素） */
    texture?(path: string, inset: number): Promise<SpriteFrame | null>;
}

const TEX = {
    panel: { path: 'ui/premium/btn_sub_n/texture', inset: 40 },
    frame: { path: 'ui/general-detail-sapphire/edge_titan/texture', inset: 24 },
    medal: { path: 'ui/general-detail-sapphire/badge_ssr/texture', inset: 0 },
    pending: { path: 'ui/general-detail-sapphire/badge_n/texture', inset: 0 },
    track: { path: 'ui/premium/bar_track/texture', inset: 0 },
};
/** 第一個影響圖示跳出的時間與間隔 */
const ICON_AT_MS = 450;
const ICON_GAP_MS = 250;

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
    private _panel: Node | null = null;
    private _icons: Node[] = [];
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
        this._panel = null;
        this._icons = [];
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
        } else if (step === 'panel') {
            this._buildPanel(W, H);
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
        // 面板由下升起，影響圖示一個個跳出
        if (this._panel) this._panel.setPosition(0, -40 * (1 - inn), 0);
        this._icons.forEach((n, i) => {
            const p = clamp01((elapsed - ICON_AT_MS - i * ICON_GAP_MS) / 220);
            fade(n, p > 0 ? 1 : 0);
            const scale = p < 1 ? 0.4 + 0.6 * p + 0.25 * Math.sin(p * Math.PI) : 1;
            n.setScale(scale, scale, 1);
        });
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

    /** 收場淡出：a 由 1 到 0 */
    fadeOut(a: number): void {
        fade(this._screen, a);
        fade(this._map, a);
    }

    destroy(): void {
        destroyAlive([this._screen, this._map]);
        this._focus = [];
        this._leaving = [];
        this._marks = [];
        this._route = null;
        this._flagGfx = null;
        this._actorNode = null;
        this._panel = null;
        this._icons = [];
    }

    /** 下方面板（日期、標題、最多三行字、影響圖示）與底部章節軸；座標以「點」計，由畫面底往上排 */
    private _buildPanel(W: number, H: number): void {
        const s = this._scene;
        const root = this._group('panel');
        const rise = mk(root, 'panel_body');
        this._panel = rise;
        const w = Math.min(440, W - 20);
        const bottom = -H / 2 + 94;
        const rows = [s.cause ?? '', ...s.lines].filter((l) => l !== '').slice(0, 3);
        const icons = s.icons.slice(0, 3);
        const lay = eventPanelLayout(rows.length, icons.length > 0);
        this._image(rise, 'panel_bg', TEX.panel, 0, bottom + lay.height / 2, w, lay.height);
        this._image(rise, 'panel_frame', TEX.frame, 0, bottom + lay.height / 2, w + 6, lay.height + 6);
        text(rise, 'panel_date', s.date, 13, 0, bottom + lay.dateY, GOLD, w - 32);
        text(rise, 'panel_title', s.title, 20, 0, bottom + lay.titleY, CREAM, w - 32);
        rows.forEach((line, i) => text(rise, 'panel_line', line, 14, 0, bottom + lay.rowY[i], CREAM, w - 28));
        icons.forEach((icon, i) => {
            const n = mk(rise, 'panel_icon');
            n.setPosition((i - (icons.length - 1) / 2) * Math.min(110, (w - 24) / 3), bottom + (lay.iconY ?? 0), 0);
            this._image(n, 'medal', TEX.medal, 0, 0, 54, 54);
            text(n, 'mark', icon.mark, 14, 0, 0, CREAM, 50);
            text(n, 'caption', icon.caption, 12, 0, -36, GOLD, 100);
            fade(n, 0);
            this._icons.push(n);
        });

        const count = s.chapters.length;
        if (count === 0) return;
        const axis = mk(root, 'chapters');
        const gap = count > 1 ? Math.min(100, (W - 64) / (count - 1)) : 0;
        const y = -H / 2 + 72;
        if (count > 1) this._image(axis, 'track', TEX.track, 0, y, gap * (count - 1), 8);
        s.chapters.forEach((c, i) => {
            const n = mk(axis, c.done ? 'chapter_done' : 'chapter');
            n.setPosition((i - (count - 1) / 2) * gap, y, 0);
            this._image(n, 'node', c.done ? TEX.medal : TEX.pending, 0, 0, 30, 30);
            text(n, 'tick', c.done ? '✓' : String(i + 1), 15, 0, 0, CREAM, 0);
            text(n, 'chapter_label', c.label, 12, 0, -24, c.done ? GOLD : CREAM, gap > 0 ? gap - 4 : 120);
        });
    }

    private _image(parent: Node, name: string, tex: { path: string; inset: number }, x: number, y: number, w: number, h: number): void {
        const n = mk(parent, name);
        n.setPosition(x, y, 0);
        n.getComponent(UITransform)!.setContentSize(w, h);
        const load = this._host.texture;
        if (!load) return;
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        load(tex.path, tex.inset).then((frame) => {
            if (!frame || !isAlive(n)) return;
            if (tex.inset > 0) sp.type = Sprite.Type.SLICED;
            sp.spriteFrame = frame;
            n.getComponent(UITransform)!.setContentSize(w, h);
        }).catch(() => { /* 缺圖就只留字 */ });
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
            const generalId = cast.generalId;
            borrowInto(face, () => load(generalId)).then((frame) => {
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
