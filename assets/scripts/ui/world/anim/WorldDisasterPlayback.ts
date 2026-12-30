/**
 * WorldDisasterPlayback — 天下大地圖災害與豐收區域動畫（PROG-2-12207）。
 *
 * 五種：locust（蝗群飛掠）、flood（河段漫水）、drought（龜裂泛黃）、plague（綠霧＋咳嗽圖示）、harvest（金麥穗上浮）。
 * 沿用 WorldMapAnimLayer 的節點池：區域底色／線條用 flags 池借一個 Graphics，小粒子用 dots 池，
 * 字章用 host 底下懶建的單一 Label（每個 host 一顆，播放期間不新建）。不用逐幀動畫，只用位移、縮放、透明度與 Graphics 重畫。
 *
 * 事件 id → 動畫種類與參數由資料檔 data/world-disaster-anim.json 決定，程式不寫死事件名。
 * 座標：center／path 為 0..1（同 AnimJob）；radius 為地圖寬的比例。
 */
import { Color, Graphics, Label, Node } from 'cc';
import animData from '../../../../resources/data/world-disaster-anim.json';
import { tr } from './WorldMapI18n';
import type { MapPt } from './WorldMapContracts';
import { hexToColor, toLocal, type AnimCtx, type GfxItem, type LocalPt, type Playback } from './WorldMapAnimPlayback';

export type DisasterKind = 'locust' | 'flood' | 'drought' | 'plague' | 'harvest';

export const DISASTER_KINDS: readonly DisasterKind[] = ['locust', 'flood', 'drought', 'plague', 'harvest'];

export interface DisasterJob {
    readonly id: string;
    readonly kind: DisasterKind;
    readonly durationSec: number;
    /** 區域中心（0..1）。 */
    readonly center: MapPt;
    /** 範圍半徑（地圖寬的比例）。 */
    readonly radius: number;
    /** flood：河段折線（0..1）；沒給就用穿過中心的一條波浪帶。 */
    readonly path?: MapPt[];
    readonly cityId?: string;
}

interface KindParams {
    durationSec: number;
    radius: number;
    particles: number;
    tintHex: string;
    stampKey: string;
    stampFallback: string;
}

interface AnimDataShape {
    events: Record<string, string>;
    kinds: Record<string, KindParams>;
    budget: { areaConcurrent: number; lowEndParticleScale: number };
}

const DATA = animData as unknown as AnimDataShape;

/** 區域動畫同時上限（資料檔；至少 1）。 */
export const DISASTER_AREA_CONCURRENT = Math.max(1, Math.round(DATA.budget.areaConcurrent));

export function isDisasterKind(k: string): k is DisasterKind {
    return (DISASTER_KINDS as readonly string[]).includes(k);
}

/** 世界事件 id → 動畫種類；沒有對照回 null。 */
export function disasterKindForEvent(eventId: string): DisasterKind | null {
    const k = DATA.events[eventId];
    return k && isDisasterKind(k) && DATA.kinds[k] ? k : null;
}

/** 由事件 id 與地點組出動畫工作（時長與範圍取資料檔）；事件沒有對照回 null。 */
export function buildDisasterJob(eventId: string, center: MapPt, opts?: { path?: MapPt[]; cityId?: string; radius?: number }): DisasterJob | null {
    const kind = disasterKindForEvent(eventId);
    if (!kind) return null;
    const p = DATA.kinds[kind];
    return {
        id: `${kind}_${eventId}`,
        kind,
        durationSec: p.durationSec,
        center,
        radius: opts?.radius ?? p.radius,
        path: opts?.path,
        cityId: opts?.cityId,
    };
}

/** QA 樣本（7456 console：__worldMapQa.play(sampleDisasterJob('plague'))）。 */
export function sampleDisasterJob(kind: DisasterKind): DisasterJob {
    const p = DATA.kinds[kind];
    return {
        id: `qa_${kind}`,
        kind,
        durationSec: p.durationSec,
        center: { x: 0.5, y: 0.45 },
        radius: p.radius,
        path: kind === 'flood' ? [{ x: 0.42, y: 0.38 }, { x: 0.47, y: 0.44 }, { x: 0.53, y: 0.46 }, { x: 0.6, y: 0.52 }] : undefined,
    };
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 淡入 0.5 秒、淡出 0.6 秒的包絡。 */
function envelope(t: number, T: number): number {
    return clamp01(t / 0.5) * clamp01((T - t) / 0.6);
}

/** 固定偽隨機（不用 Math.random，動畫可重現）。 */
function rnd(i: number, salt: number): number {
    const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
    return s - Math.floor(s);
}

// 字章：每個 host 一顆，懶建一次、重複使用。
const STAMPS = new WeakMap<Node, Label>();

function stampOf(host: Node): Label {
    let label = STAMPS.get(host);
    if (!label) {
        const node = new Node('world_area_stamp');
        node.layer = host.layer;
        label = node.addComponent(Label);
        label.fontSize = 24;
        label.lineHeight = 26;
        label.isBold = true;
        node.active = false;
        host.addChild(node);
        STAMPS.set(host, label);
    }
    return label;
}

const STAMP_COLOR: Record<DisasterKind, Color> = {
    locust: new Color(120, 70, 20, 255),
    flood: new Color(40, 90, 170, 255),
    drought: new Color(160, 100, 30, 255),
    plague: new Color(50, 130, 50, 255),
    harvest: new Color(215, 150, 10, 255),
};

export class DisasterPlayback implements Playback {
    readonly kind: DisasterKind;
    readonly durationSec: number;
    private readonly c: LocalPt;
    private readonly r: number;
    private readonly params: KindParams;
    private readonly tint: Color;
    private readonly path: LocalPt[] | null;
    private readonly area: GfxItem | null;
    private readonly parts: GfxItem[] = [];
    private readonly stamp: Label;

    constructor(job: DisasterJob, private readonly ctx: AnimCtx) {
        this.kind = job.kind;
        this.params = DATA.kinds[job.kind];
        this.durationSec = Math.max(1.2, job.durationSec);
        this.c = toLocal(job.center, ctx.mapW, ctx.mapH);
        this.r = Math.max(24, job.radius * ctx.mapW);
        this.tint = hexToColor(this.params.tintHex);
        this.path = job.path && job.path.length >= 2 ? job.path.map((p) => toLocal(p, ctx.mapW, ctx.mapH)) : null;

        this.area = ctx.flags.acquire();
        if (this.area) {
            this.area.node.active = true;
            this.area.node.setPosition(0, 0, 0);
            this.area.node.angle = 0;
            this.area.opacity.opacity = 255;
        }
        let n = this.params.particles;
        if (ctx.lowEnd) n = Math.max(this.kind === 'flood' || this.kind === 'plague' ? 2 : 0, Math.round(n * DATA.budget.lowEndParticleScale));
        for (let i = 0; i < n; i++) {
            const it = ctx.dots.acquire();
            if (!it) break;
            it.node.active = true;
            it.opacity.opacity = 0;
            this._drawPart(it.gfx);
            this.parts.push(it);
        }
        this.stamp = stampOf(ctx.host);
        this.stamp.string = tr(this.params.stampKey, this.params.stampFallback);
        this.stamp.color = STAMP_COLOR[this.kind];
        this.stamp.node.active = true;
        this.stamp.node.setPosition(this.c.x, this.c.y + this.r * 0.55 + 16, 0);
        this.stamp.node.setScale(1, 1, 1);
    }

    // --- 粒子外觀（建構時畫一次） ---
    private _drawPart(g: Graphics): void {
        g.clear();
        switch (this.kind) {
            case 'locust':
                g.fillColor = new Color(40, 30, 18, 255);
                g.ellipse(0, 0, 3.2, 1.6);
                g.fill();
                g.strokeColor = new Color(60, 48, 30, 255);
                g.lineWidth = 1;
                g.moveTo(-1, 0);
                g.lineTo(-3, 3);
                g.moveTo(1, 0);
                g.lineTo(3, 3);
                g.stroke();
                break;
            case 'flood':
                g.strokeColor = new Color(220, 240, 255, 230);
                g.lineWidth = 2;
                g.circle(0, 0, 10);
                g.stroke();
                break;
            case 'plague': {
                // 咳嗽圖示：對話泡＋三個小點
                g.fillColor = new Color(235, 245, 225, 235);
                g.strokeColor = new Color(60, 110, 50, 255);
                g.lineWidth = 1.5;
                g.circle(0, 0, 9);
                g.fill();
                g.stroke();
                g.fillColor = new Color(60, 110, 50, 255);
                g.circle(-4, 0, 1.4);
                g.circle(0, 0, 1.4);
                g.circle(4, 0, 1.4);
                g.fill();
                break;
            }
            case 'harvest':
                g.strokeColor = new Color(190, 140, 20, 255);
                g.lineWidth = 1.5;
                g.moveTo(0, -7);
                g.lineTo(0, 5);
                g.stroke();
                g.fillColor = new Color(250, 205, 60, 255);
                g.ellipse(-2.5, 3, 1.6, 3);
                g.ellipse(2.5, 3, 1.6, 3);
                g.ellipse(0, 6, 1.6, 3);
                g.fill();
                break;
            default:
                break;
        }
    }

    update(elapsed: number): boolean {
        const T = this.durationSec;
        const t = Math.min(elapsed, T);
        const env = envelope(t, T);
        switch (this.kind) {
            case 'locust':
                this._locust(t, env);
                break;
            case 'flood':
                this._flood(t, env);
                break;
            case 'drought':
                this._drought(t, env);
                break;
            case 'plague':
                this._plague(t, env);
                break;
            case 'harvest':
                this._harvest(t, env);
                break;
        }
        // 字章：浮起、隨包絡淡入淡出（Label 用縮放表示出現／消失，免多一個 UIOpacity）
        const sc = 0.4 + 0.6 * env;
        this.stamp.node.setScale(sc, sc, 1);
        this.stamp.node.active = env > 0.02;
        this.stamp.node.setPosition(this.c.x, this.c.y + this.r * 0.55 + 16 + Math.sin(t * 3) * 2, 0);
        return elapsed >= T;
    }

    private _ellipseTint(g: Graphics, a: number, rx: number, ry: number): void {
        g.fillColor = new Color(this.tint.r, this.tint.g, this.tint.b, Math.round(a));
        g.ellipse(this.c.x, this.c.y, rx, ry);
        g.fill();
    }

    private _locust(t: number, env: number): void {
        if (this.area) {
            this.area.gfx.clear();
            this._ellipseTint(this.area.gfx, 70 * env, this.r, this.r * 0.7);
        }
        const T = this.durationSec;
        const sweep = (t / T - 0.5) * this.r * 1.6;
        for (let i = 0; i < this.parts.length; i++) {
            const it = this.parts[i];
            const a = rnd(i, 1) * Math.PI * 2 + t * (2.2 + rnd(i, 2) * 2);
            const rr = this.r * (0.25 + rnd(i, 3) * 0.75);
            const x = this.c.x + sweep + Math.cos(a) * rr * 0.9;
            const y = this.c.y + Math.sin(a * 1.3) * rr * 0.55 + Math.sin(t * 9 + i) * 2;
            it.node.setPosition(x, y, 0);
            it.node.setScale(Math.cos(a) >= 0 ? 1 : -1, 1, 1);
            it.opacity.opacity = Math.round(255 * env);
        }
    }

    /** flood 的河段：沒給 path 就用穿過中心的波浪帶。 */
    private _riverPoint(f: number, t: number): LocalPt {
        const pts = this.path;
        if (pts) {
            const idx = clamp01(f) * (pts.length - 1);
            const i = Math.min(pts.length - 2, Math.floor(idx));
            const k = idx - i;
            return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
        }
        const x = this.c.x + (f - 0.5) * this.r * 2.2;
        return { x, y: this.c.y + Math.sin(f * 6 + t * 1.5) * this.r * 0.12 };
    }

    private _flood(t: number, env: number): void {
        if (this.area) {
            const g = this.area.gfx;
            g.clear();
            // 漫水：寬帶（半透明）＋中心深色細線，寬度隨包絡加寬
            const width = 6 + 12 * env;
            const steps = 14;
            g.lineJoin = Graphics.LineJoin.ROUND;
            g.lineCap = Graphics.LineCap.ROUND;
            g.strokeColor = new Color(this.tint.r, this.tint.g, this.tint.b, Math.round(120 * env));
            g.lineWidth = width;
            for (let i = 0; i <= steps; i++) {
                const p = this._riverPoint(i / steps, t);
                if (i === 0) g.moveTo(p.x, p.y);
                else g.lineTo(p.x, p.y);
            }
            g.stroke();
            g.strokeColor = new Color(30, 70, 150, Math.round(200 * env));
            g.lineWidth = Math.max(2, width * 0.3);
            for (let i = 0; i <= steps; i++) {
                const p = this._riverPoint(i / steps, t);
                if (i === 0) g.moveTo(p.x, p.y);
                else g.lineTo(p.x, p.y);
            }
            g.stroke();
        }
        const n = this.parts.length;
        for (let i = 0; i < n; i++) {
            const it = this.parts[i];
            const ph = (t * 0.7 + i / Math.max(1, n)) % 1;
            const p = this._riverPoint((i + 0.5) / n, t);
            it.node.setPosition(p.x, p.y, 0);
            const s = 0.4 + ph * 1.1;
            it.node.setScale(s, s * 0.6, 1);
            it.opacity.opacity = Math.round(255 * (1 - ph) * env);
        }
    }

    private _drought(t: number, env: number): void {
        if (!this.area) return;
        const g = this.area.gfx;
        // 龜裂線隨時間一條條長出來
        const total = 9;
        const shown = Math.min(total, Math.floor(clamp01(t / (this.durationSec * 0.6)) * total) + 1);
        g.clear();
        this._ellipseTint(g, 85 * env, this.r, this.r * 0.7);
        g.strokeColor = new Color(90, 55, 20, Math.round(230 * env));
        g.lineWidth = 1.6;
        for (let k = 0; k < shown; k++) {
            const a = (k / total) * Math.PI * 2 + rnd(k, 5) * 0.5;
            let x = this.c.x;
            let y = this.c.y;
            g.moveTo(x, y);
            const segs = 4;
            for (let s = 1; s <= segs; s++) {
                const len = (this.r * (0.8 + rnd(k, 6) * 0.4)) / segs;
                const jitter = (rnd(k * 7 + s, 7) - 0.5) * 1.2;
                x += Math.cos(a + jitter) * len;
                y += Math.sin(a + jitter) * len * 0.7;
                g.lineTo(x, y);
            }
        }
        g.stroke();
    }

    private _plague(t: number, env: number): void {
        const spread = 0.6 + 0.4 * clamp01(t / this.durationSec);
        if (this.area) {
            const g = this.area.gfx;
            g.clear();
            for (let k = 0; k < 3; k++) {
                const ang = t * 0.6 + k * 2.1;
                const ox = Math.cos(ang) * this.r * 0.22 * spread;
                const oy = Math.sin(ang) * this.r * 0.14 * spread;
                const breathe = 1 + Math.sin(t * 2 + k) * 0.06;
                g.fillColor = new Color(this.tint.r, this.tint.g, this.tint.b, Math.round(62 * env));
                g.ellipse(this.c.x + ox, this.c.y + oy, this.r * spread * breathe * (1 - k * 0.12), this.r * spread * 0.7 * breathe * (1 - k * 0.12));
                g.fill();
            }
        }
        const n = this.parts.length;
        for (let i = 0; i < n; i++) {
            const it = this.parts[i];
            const ph = (t * 0.55 + i / Math.max(1, n)) % 1;
            const bx = this.c.x + (rnd(i, 9) - 0.5) * this.r * 1.2;
            it.node.setPosition(bx + Math.sin(ph * 6 + i) * 4, this.c.y + 4 + ph * this.r * 0.9, 0);
            const s = 0.7 + 0.5 * Math.sin(clamp01(ph) * Math.PI);
            it.node.setScale(s, s, 1);
            it.opacity.opacity = Math.round(255 * Math.sin(clamp01(ph) * Math.PI) * env);
        }
    }

    private _harvest(t: number, env: number): void {
        if (this.area) {
            this.area.gfx.clear();
            // 金黃地氣＋輕微呼吸
            const breathe = 1 + Math.sin(t * 2.4) * 0.04;
            this._ellipseTint(this.area.gfx, 80 * env, this.r * breathe, this.r * 0.7 * breathe);
        }
        const n = this.parts.length;
        for (let i = 0; i < n; i++) {
            const it = this.parts[i];
            const ph = (t * 0.45 + rnd(i, 11)) % 1;
            const bx = this.c.x + (rnd(i, 12) - 0.5) * this.r * 1.5;
            it.node.setPosition(bx + Math.sin(t * 3 + i) * 3, this.c.y - this.r * 0.3 + ph * this.r * 1.1, 0);
            it.node.angle = Math.sin(t * 4 + i) * 12;
            it.opacity.opacity = Math.round(255 * Math.sin(clamp01(ph) * Math.PI) * env);
        }
    }

    dispose(): void {
        if (this.area) {
            this.area.gfx.clear();
            this.area.node.active = false;
            this.ctx.flags.release(this.area);
        }
        for (const it of this.parts) {
            it.node.active = false;
            it.node.angle = 0;
            it.node.setScale(1, 1, 1);
            it.opacity.opacity = 255;
            this.ctx.dots.release(it);
        }
        this.parts.length = 0;
        this.stamp.node.active = false;
    }
}
