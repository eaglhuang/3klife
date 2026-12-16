/**
 * WorldMapAnimPlayback — 天下大地圖事件動畫的三種播放器（army／duel／flag）。
 *
 * 每種播放器只管自己的時間軸：update(elapsed) 依經過秒數擺位置、旋轉、透明度；
 * 節點全部從 WorldMapAnimLayer 的池借出（GfxPool／QActorPool），dispose() 還回池，播放中不新建節點。
 * 不用逐幀動畫，只用位移、旋轉、縮放、透明度與 Graphics 重畫。
 *
 * 座標：path 是 0..1；toLocal 轉成地圖內容的中心座標（原點在中央，y 向上）。
 */
import { Color, Graphics, Label, Node, UIOpacity } from 'cc';
import { drawCrossSlash } from './WorldMapBattleFxDraw';
import { tr } from './WorldMapI18n';
import { QActorPool } from '../../../shared/presentation/anim/QActorPool';
import type { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { faceIdFor, surnameFor, type WorldMapFaces } from './WorldMapQFaces';
import type { AnimJob, MapPt } from './WorldMapContracts';

export interface LocalPt {
    x: number;
    y: number;
}

/** 池化單位：一個掛 Graphics＋透明度的節點。 */
export interface GfxItem {
    readonly node: Node;
    readonly gfx: Graphics;
    readonly opacity: UIOpacity;
}

export interface AnimCtx {
    readonly host: Node;
    mapW: number;
    mapH: number;
    lowEnd: boolean;
    readonly flags: QActorPool<GfxItem>;
    readonly dots: QActorPool<GfxItem>;
    readonly heads: QActorPool<QHeadView>;
    readonly faces: WorldMapFaces;
    /** 交戰字章：整層共用一顆（同時只會有一場交戰） */
    readonly seal: { node: Node; label: Label };
}

export interface Playback {
    readonly kind: string;
    readonly durationSec: number;
    /** 回傳 true 表示已播完（呼叫端會 dispose 並移除）。 */
    update(elapsed: number): boolean;
    dispose(): void;
}

export function hexToColor(hex: string, alpha = 255): Color {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return new Color(255, 255, 255, alpha);
    const n = parseInt(m[1], 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOut(t: number): number {
    const u = 1 - clamp01(t);
    return 1 - u * u * u;
}

/** 把 0..1 座標轉成地圖內容座標（中心為原點，y 向上）。 */
export function toLocal(p: MapPt, mapW: number, mapH: number): LocalPt {
    return { x: (p.x - 0.5) * mapW, y: (0.5 - p.y) * mapH };
}

/** 折線：依弧長取點與行進方向（沿用於 army）。 */
class Polyline {
    readonly pts: LocalPt[];
    private readonly cum: number[] = [0];
    readonly total: number;

    constructor(pts: LocalPt[]) {
        this.pts = pts.length > 0 ? pts : [{ x: 0, y: 0 }];
        for (let i = 1; i < this.pts.length; i++) {
            const a = this.pts[i - 1];
            const b = this.pts[i];
            this.cum.push(this.cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
        }
        this.total = this.cum[this.cum.length - 1];
    }

    /** f 為 0..1（沿弧長）；回傳位置與水平方向 ±1。 */
    at(f: number): { x: number; y: number; dir: number } {
        if (this.pts.length === 1 || this.total <= 0) return { x: this.pts[0].x, y: this.pts[0].y, dir: 1 };
        const d = clamp01(f) * this.total;
        let i = 1;
        while (i < this.cum.length - 1 && this.cum[i] < d) i++;
        const seg = this.cum[i] - this.cum[i - 1];
        const k = seg > 0 ? (d - this.cum[i - 1]) / seg : 0;
        const a = this.pts[i - 1];
        const b = this.pts[i];
        const dx = b.x - a.x;
        return { x: a.x + dx * k, y: a.y + (b.y - a.y) * k, dir: dx < 0 ? -1 : 1 };
    }
}

/** QHeadView 的節點預設在 DEFAULT 層，UI 相機看不到；掛上地圖後整串換成地圖的層。 */
function adoptLayer(root: Node, layer: number): void {
    root.layer = layer;
    for (const c of root.children) adoptLayer(c, layer);
}

/** 一顆還在等臉的 Q 頭（臉載好後 retryDress 會換上）。 */
export interface PendingDress {
    view: QHeadView;
    faceKey: string;
    color: Color;
    headH: number;
    flip: boolean;
}

/**
 * 幫一顆池化 Q 頭換上君主面孔。素材還沒載入完（或載失敗）先掛「旗色圓＋姓氏」徽章，永遠不用方塊；
 * 回傳 true＝已是真臉、false＝徽章（呼叫端記進待換清單，之後 retryDress）。
 */
export function dressHead(view: QHeadView, ctx: AnimCtx, faceKey: string, color: Color, headH: number, flipFace = false): boolean {
    const frame = ctx.faces.frameFor(faceKey, flipFace, view);
    if (frame) {
        view.setAvatar(frame, headH, headH * 0.35, color, { scale: 1, dy: 0 });
        return true;
    }
    view.setBadge(color, headH, surnameFor(faceKey));
    return false;
}

/** 每幀呼叫：待換清單裡的臉載好了就換上，清單隨之縮短。 */
export function retryDress(list: PendingDress[], ctx: AnimCtx): void {
    for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        if (dressHead(p.view, ctx, p.faceKey, p.color, p.headH, p.flip)) list.splice(i, 1);
    }
}

/** 取一組池化節點；池滿回 null（呼叫端降級，不新建）。 */
function borrow<T>(pool: QActorPool<T>): T | null {
    return pool.acquire();
}

// ---------------------------------------------------------------------------
// army：主將 Q 頭領兩個隨從 Q 頭，沿道路一路跳著行軍
// ---------------------------------------------------------------------------

const ARMY_LAG_MAX = 0.28;
const ARMY_LAG_STEP = 0.09;
/** 主將 Q 頭約 64 地圖像素（1280 寬畫面約 40px，可辨）；隨從較小 */
const ARMY_LEAD_H = 64;
const ARMY_FOLLOW_H = 44;

export class ArmyPlayback implements Playback {
    readonly kind = 'army' as const;
    readonly durationSec: number;
    private readonly line: Polyline;
    private readonly units: { view: QHeadView; lag: number; hopH: number }[] = [];
    private readonly pending: PendingDress[] = [];

    constructor(job: AnimJob, private readonly ctx: AnimCtx) {
        this.durationSec = Math.max(0.6, job.durationSec);
        this.line = new Polyline(job.path.map((p) => toLocal(p, ctx.mapW, ctx.mapH)));
        // 一組＝主將＋兩個隨從；低階機只留主將
        const n = ctx.lowEnd ? 1 : 3;
        const color = hexToColor(job.colorHex);
        const faceKey = job.rulerId ?? job.colorHex;
        for (let i = 0; i < n; i++) {
            const view = borrow(ctx.heads);
            if (!view) break;
            const h = i === 0 ? ARMY_LEAD_H : ARMY_FOLLOW_H;
            if (!dressHead(view, ctx, faceKey, color, h, i > 0)) this.pending.push({ view, faceKey, color, headH: h, flip: i > 0 });
            ctx.host.addChild(view.root);
            adoptLayer(view.root, ctx.host.layer);
            view.root.active = true;
            this.units.push({ view, lag: i * ARMY_LAG_STEP, hopH: i === 0 ? 16 : 12 });
        }
    }

    update(elapsed: number): boolean {
        if (this.pending.length > 0) retryDress(this.pending, this.ctx);
        const f = clamp01(elapsed / this.durationSec);
        for (let i = 0; i < this.units.length; i++) {
            const u = this.units[i];
            const p = clamp01((f - u.lag) / (1 - ARMY_LAG_MAX));
            const at = this.line.at(p);
            const moving = p > 0 && p < 1;
            // 跳著走：頭離地的拋物線，影子隨高度縮小
            const hop = moving ? Math.abs(Math.sin(elapsed * 8 + i * 1.7)) * u.hopH : 0;
            const v = u.view;
            v.root.setPosition(at.x, at.y, 0);
            v.head.setPosition(0, v.lift + v.headH * 0.5 + hop, 0);
            v.head.setScale(at.dir, 1, 1);
            const sh = 1 - hop / (u.hopH * 2.5);
            v.shadow.setScale(sh, sh, 1);
            v.root.active = p < 1;
        }
        return f >= 1;
    }

    dispose(): void {
        for (const u of this.units) {
            u.view.root.active = false;
            this.ctx.faces.releaseOwner(u.view);
            u.view.clearFaceFrames();
            this.ctx.heads.release(u.view);
        }
        this.units.length = 0;
    }
}

// ---------------------------------------------------------------------------
// duel：兩顆君主 Q 頭互撞＋煙塵；缺 Q 頭時退回旗＋字章
// ---------------------------------------------------------------------------

const DUEL_APPROACH = 0.35;
const DUEL_FADE = 0.45;
const DUEL_GAP_START = 110;
const DUEL_GAP_CLASH = 34;

export class DuelPlayback implements Playback {
    readonly kind = 'duel' as const;
    readonly durationSec: number;
    private readonly center: LocalPt;
    private readonly headH: number;
    private readonly heads: QHeadView[] = [];
    private readonly fallbackFlags: GfxItem[] = [];
    private smoke: GfxItem | null = null;
    private readonly pending: PendingDress[] = [];

    constructor(job: AnimJob, private readonly ctx: AnimCtx) {
        this.durationSec = Math.max(1.2, job.durationSec);
        const last = job.path.length > 0 ? job.path[job.path.length - 1] : { x: 0.5, y: 0.5 };
        this.center = toLocal(last, ctx.mapW, ctx.mapH);
        this.headH = ctx.lowEnd ? 44 : 60;
        const colorA = job.colorHex;
        const colorB = job.fromColorHex ?? job.colorHex;
        const sides = [colorA, colorB];
        for (let i = 0; i < 2; i++) {
            const view = borrow(ctx.heads);
            if (!view) break;
            view.seed = i === 0 ? 11 : 29;
            const faceKey = (i === 0 ? job.rulerA : job.rulerB) ?? sides[i];
            const sameAsA = i === 1 && faceIdFor(faceKey) === faceIdFor(job.rulerA ?? sides[0]);
            const col = hexToColor(sides[i]);
            if (!dressHead(view, ctx, faceKey, col, this.headH, sameAsA)) this.pending.push({ view, faceKey, color: col, headH: this.headH, flip: sameAsA });
            ctx.host.addChild(view.root);
            adoptLayer(view.root, ctx.host.layer);
            view.root.active = true;
            this.heads.push(view);
        }
        if (this.heads.length < 2) {
            // 退回：旗（沒有 Q 頭時用旗色代替）
            for (let i = this.heads.length; i < 2; i++) {
                const item = borrow(ctx.flags);
                if (!item) break;
                item.node.active = true;
                this._drawBanner(item.gfx, hexToColor(sides[i]));
                this.fallbackFlags.push(item);
            }
        }
        this.smoke = borrow(ctx.dots);
        if (this.smoke) {
            this.smoke.node.active = true;
            this.smoke.opacity.opacity = 255;
        }
        ctx.seal.label.string = tr('world.map.anim.duelSeal', '戰');
        ctx.seal.label.color = new Color(200, 40, 30, 255);
        ctx.seal.node.active = true;
    }

    private _drawBanner(g: Graphics, color: Color): void {
        g.clear();
        g.strokeColor = new Color(60, 45, 30, 255);
        g.lineWidth = 2;
        g.moveTo(0, 0);
        g.lineTo(0, 30);
        g.stroke();
        g.fillColor = color;
        g.rect(0, 18, 14, 10);
        g.fill();
    }

    update(elapsed: number): boolean {
        if (this.pending.length > 0) retryDress(this.pending, this.ctx);
        const T = this.durationSec;
        const t = Math.min(elapsed, T);
        // 靠近 → 互撞（左右晃）→ 收場縮小淡出
        let gap: number;
        if (t < DUEL_APPROACH) {
            gap = DUEL_GAP_START + (DUEL_GAP_CLASH - DUEL_GAP_START) * (t / DUEL_APPROACH);
        } else {
            gap = DUEL_GAP_CLASH + Math.abs(Math.sin((t - DUEL_APPROACH) * 16)) * 6;
        }
        const fadeStart = T - DUEL_FADE;
        const scale = t > fadeStart ? clamp01(1 - (t - fadeStart) / DUEL_FADE) : 1;
        const wob = t >= DUEL_APPROACH ? Math.sin((t - DUEL_APPROACH) * 16) * 12 : 0;
        const pos = [
            { x: this.center.x - gap / 2, y: this.center.y },
            { x: this.center.x + gap / 2, y: this.center.y },
        ];
        for (let i = 0; i < this.heads.length; i++) {
            const h = this.heads[i];
            h.root.setPosition(pos[i].x, pos[i].y, 0);
            h.root.setScale(scale, scale, 1);
            h.head.angle = i === 0 ? wob : -wob;
            h.head.setPosition(0, h.lift + h.headH * 0.5 + (t >= DUEL_APPROACH ? Math.abs(Math.sin((t - DUEL_APPROACH) * 16)) * 8 : 0), 0);
            h.head.setScale(i === 0 ? 1 : -1, 1, 1);
        }
        for (let i = 0; i < this.fallbackFlags.length; i++) {
            const f = this.fallbackFlags[i];
            f.node.setPosition(pos[i].x, pos[i].y - this.headH * 0.5, 0);
            f.node.setScale(scale, scale, 1);
        }
        if (this.smoke) {
            this._drawSmoke(this.smoke.gfx, t);
            this.smoke.node.setPosition(this.center.x, this.center.y - this.headH * 0.4, 0);
            this.smoke.opacity.opacity = Math.round(255 * scale);
        }
        const seal = this.ctx.seal;
        seal.node.setPosition(this.center.x, this.center.y + this.headH * 1.1, 0);
        seal.node.setScale(scale, scale, 1);
        return elapsed >= T;
    }

    private _drawSmoke(g: Graphics, t: number): void {
        g.clear();
        if (t < DUEL_APPROACH) return;
        for (let k = 0; k < 5; k++) {
            const ph = ((t * 2.2 + k * 0.2) % 1);
            const r = 8 + 18 * ph;
            g.fillColor = new Color(110, 98, 86, Math.round(150 * (1 - ph)));
            g.circle((k - 2) * 9, ph * 10, r);
            g.fill();
        }
        // 刀光：每次互撞的前段，兩道交叉白光
        const beat = ((t - DUEL_APPROACH) * 16 / Math.PI) % 1;
        if (beat < 0.3) {
            const a = Math.round(255 * (1 - beat / 0.3));
            drawCrossSlash(g, 0, 57, 32, 19, a, 3);
        }
    }

    dispose(): void {
        for (const h of this.heads) {
            h.root.active = false;
            this.ctx.faces.releaseOwner(h);
            h.clearFaceFrames();
            this.ctx.heads.release(h);
        }
        this.heads.length = 0;
        for (const f of this.fallbackFlags) {
            f.node.active = false;
            this.ctx.flags.release(f);
        }
        this.fallbackFlags.length = 0;
        if (this.smoke) {
            this.smoke.node.active = false;
            this.ctx.dots.release(this.smoke);
            this.smoke = null;
        }
        this.ctx.seal.node.active = false;
    }
}

// ---------------------------------------------------------------------------
// flag：舊旗倒下、新旗落下插進城、城環換色 0.6 秒、光點
// ---------------------------------------------------------------------------

const FLAG_FALL = 0.5;
const FLAG_RING = 0.6;
const FLAG_TOPPLE_AT = 0.5;
const FLAG_TOPPLE_SEC = 0.6;
const FLAG_DOT_AT = 0.6;
const FLAG_DOT_COUNT = 8;

export class FlagPlayback implements Playback {
    readonly kind = 'flag' as const;
    readonly durationSec: number;
    private readonly at: LocalPt;
    private readonly newColor: Color;
    private readonly oldColor: Color;
    private newFlag: GfxItem | null = null;
    private oldFlag: GfxItem | null = null;
    private ring: GfxItem | null = null;
    private readonly dots: GfxItem[] = [];
    private dotsSpawned = false;

    constructor(job: AnimJob, private readonly ctx: AnimCtx) {
        this.durationSec = Math.max(1.4, job.durationSec);
        const last = job.path.length > 0 ? job.path[job.path.length - 1] : { x: 0.5, y: 0.5 };
        this.at = toLocal(last, ctx.mapW, ctx.mapH);
        this.newColor = hexToColor(job.colorHex);
        this.oldColor = hexToColor(job.fromColorHex ?? '#8a8478');
        this.ring = borrow(ctx.flags);
        if (this.ring) this.ring.node.active = true;
        this.newFlag = borrow(ctx.flags);
        if (this.newFlag) {
            this.newFlag.node.active = true;
            this._drawFlag(this.newFlag.gfx, this.newColor);
        }
        if (job.fromColorHex) {
            this.oldFlag = borrow(ctx.flags);
            if (this.oldFlag) {
                this.oldFlag.node.active = true;
                this._drawFlag(this.oldFlag.gfx, this.oldColor);
            }
        }
    }

    private _drawFlag(g: Graphics, color: Color): void {
        g.clear();
        g.strokeColor = new Color(60, 45, 30, 255);
        g.lineWidth = 2;
        g.moveTo(0, 0);
        g.lineTo(0, 34);
        g.stroke();
        g.fillColor = color;
        g.moveTo(0, 34);
        g.lineTo(16, 28);
        g.lineTo(0, 22);
        g.close();
        g.fill();
    }

    private _drawRing(g: Graphics, color: Color, alpha: number): void {
        g.clear();
        g.strokeColor = new Color(color.r, color.g, color.b, alpha);
        g.lineWidth = 3;
        g.circle(0, 0, 14);
        g.stroke();
    }

    private _spawnDots(): void {
        for (let k = 0; k < FLAG_DOT_COUNT; k++) {
            const item = borrow(this.ctx.dots);
            if (!item) break;
            item.node.active = true;
            item.gfx.clear();
            item.gfx.fillColor = new Color(255, 236, 170, 255);
            item.gfx.circle(0, 0, 3);
            item.gfx.fill();
            this.dots.push(item);
        }
    }

    update(elapsed: number): boolean {
        const T = this.durationSec;
        const t = Math.min(elapsed, T);
        const ax = this.at.x;
        const ay = this.at.y;

        if (this.newFlag) {
            const fall = easeOut(t / FLAG_FALL);
            this.newFlag.node.setPosition(ax + 6, ay + (1 - fall) * 60, 0);
            this.newFlag.node.angle = 0;
        }
        if (this.oldFlag) {
            const k = clamp01((t - FLAG_TOPPLE_AT) / FLAG_TOPPLE_SEC);
            this.oldFlag.node.setPosition(ax - 6, ay, 0);
            this.oldFlag.node.angle = -90 * easeOut(k);
        }
        if (this.ring) {
            const k = clamp01(t / FLAG_RING);
            const c = new Color(
                Math.round(this.oldColor.r + (this.newColor.r - this.oldColor.r) * k),
                Math.round(this.oldColor.g + (this.newColor.g - this.oldColor.g) * k),
                Math.round(this.oldColor.b + (this.newColor.b - this.oldColor.b) * k),
                255,
            );
            this.ring.node.setPosition(ax, ay, 0);
            this._drawRing(this.ring.gfx, c, 230 * (1 - 0.3 * k));
        }
        if (!this.dotsSpawned && t >= FLAG_DOT_AT) {
            this.dotsSpawned = true;
            this._spawnDots();
        }
        const dk = clamp01((t - FLAG_DOT_AT) / (T - FLAG_DOT_AT));
        for (let k = 0; k < this.dots.length; k++) {
            const item = this.dots[k];
            const ang = (k / FLAG_DOT_COUNT) * Math.PI * 2;
            const r = 12 + 34 * easeOut(dk);
            item.node.setPosition(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r * 0.6, 0);
            item.opacity.opacity = Math.round(255 * (1 - dk));
        }
        return elapsed >= T;
    }

    dispose(): void {
        const release = (item: GfxItem | null): void => {
            if (!item) return;
            item.node.active = false;
            this.ctx.flags.release(item);
        };
        release(this.newFlag);
        release(this.oldFlag);
        release(this.ring);
        this.newFlag = null;
        this.oldFlag = null;
        this.ring = null;
        for (const d of this.dots) {
            d.node.active = false;
            this.ctx.dots.release(d);
        }
        this.dots.length = 0;
    }
}

/** 建立一個節點池用的 GfxItem（節點掛 Graphics＋UIOpacity；池還回時 active=false）。 */
export function makeGfxItem(host: Node, name: string): GfxItem {
    const node = new Node(`world_${name}`);
    node.layer = host.layer;
    const gfx = node.addComponent(Graphics);
    const opacity = node.addComponent(UIOpacity);
    node.active = false;
    host.addChild(node);
    return { node, gfx, opacity };
}
