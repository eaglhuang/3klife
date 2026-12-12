/**
 * FrontierPlayback — 邊疆部族小隊伍動畫（入侵／劫掠／朝貢／議和／叛亂）。
 *
 * 小隊伍沿 job.path（0..1 座標，通常是「邊緣剪影 → 邊州城」，叛亂則反向）走過去。
 * 用現有節點池（AnimCtx.soldiers），算在 WorldMapAnimLayer 同時 ≤3 的預算內；池滿就少出幾人，不新建節點。
 * 無美術：全用 Graphics 小方塊占位；朝貢隊首帶金色貢品，議和隊首舉白旗。
 */
import { Color, Graphics } from 'cc';
import { hexToColor, toLocal, type AnimCtx, type GfxItem, type LocalPt, type Playback } from './WorldMapAnimPlayback';
import type { AnimJob } from './WorldMapContracts';

import type { FrontierAct } from './FrontierGeometry';

interface ActStyle {
    readonly count: number;
    readonly lagStep: number;
    /** 隊首手上拿的東西 */
    readonly carry: 'none' | 'gift' | 'whiteFlag' | 'torch';
    readonly speed: number;
}

const ACT_STYLE: Readonly<Record<FrontierAct, ActStyle>> = {
    invade: { count: 8, lagStep: 0.03, carry: 'none', speed: 1 },
    raid: { count: 5, lagStep: 0.05, carry: 'torch', speed: 1.15 },
    tribute: { count: 3, lagStep: 0.07, carry: 'gift', speed: 0.8 },
    peace: { count: 2, lagStep: 0.06, carry: 'whiteFlag', speed: 0.85 },
    revolt: { count: 6, lagStep: 0.04, carry: 'torch', speed: 1 },
};

const LAG_MAX_FACTOR = 8;

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 在折線上依弧長取點；回傳位置與水平方向 ±1。 */
function pointAt(pts: readonly LocalPt[], cum: readonly number[], total: number, f: number): { x: number; y: number; dir: number } {
    if (pts.length === 1 || total <= 0) return { x: pts[0].x, y: pts[0].y, dir: 1 };
    const d = clamp01(f) * total;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1];
    const k = seg > 0 ? (d - cum[i - 1]) / seg : 0;
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    return { x: a.x + dx * k, y: a.y + (b.y - a.y) * k, dir: dx < 0 ? -1 : 1 };
}

export class FrontierPlayback implements Playback {
    readonly kind = 'frontier' as const;
    readonly durationSec: number;
    private readonly pts: LocalPt[];
    private readonly cum: number[] = [0];
    private readonly total: number;
    private readonly style: ActStyle;
    private readonly units: { item: GfxItem; lag: number }[] = [];
    private readonly lagMax: number;

    constructor(job: AnimJob, private readonly ctx: AnimCtx) {
        const act = job.frontier?.act ?? 'invade';
        this.style = ACT_STYLE[act];
        this.durationSec = Math.max(0.8, job.durationSec / this.style.speed);
        const raw = job.path.map((p) => toLocal(p, ctx.mapW, ctx.mapH));
        this.pts = raw.length > 0 ? raw : [{ x: 0, y: 0 }];
        for (let i = 1; i < this.pts.length; i++) {
            this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].y - this.pts[i - 1].y));
        }
        this.total = this.cum[this.cum.length - 1];
        const wanted = ctx.lowEnd ? Math.max(2, Math.round(this.style.count / 2)) : this.style.count;
        this.lagMax = Math.min(0.4, this.style.lagStep * LAG_MAX_FACTOR);
        const color = hexToColor(job.colorHex);
        for (let i = 0; i < wanted; i++) {
            const item = ctx.soldiers.acquire();
            if (!item) break;
            item.node.active = true;
            this._draw(item.gfx, color, i === 0);
            item.opacity.opacity = 255;
            this.units.push({ item, lag: i * this.style.lagStep });
        }
    }

    private _draw(g: Graphics, color: Color, leader: boolean): void {
        g.clear();
        // 剪影風：深色身體＋部族色頭帶，比漢軍小兵矮一點
        g.fillColor = new Color(48, 36, 28, 255);
        g.rect(-4, -10, 8, 12);
        g.fill();
        g.fillColor = color;
        g.rect(-4, -2, 8, 3);
        g.fill();
        if (!leader) return;
        switch (this.style.carry) {
            case 'gift':
                g.fillColor = new Color(232, 184, 60, 255);
                g.rect(-6, -22, 12, 10);
                g.fill();
                break;
            case 'whiteFlag':
                g.strokeColor = new Color(60, 45, 30, 255);
                g.lineWidth = 1.5;
                g.moveTo(0, -10);
                g.lineTo(0, -26);
                g.stroke();
                g.fillColor = new Color(245, 240, 228, 255);
                g.moveTo(0, -26);
                g.lineTo(11, -22);
                g.lineTo(0, -18);
                g.close();
                g.fill();
                break;
            case 'torch':
                g.strokeColor = new Color(90, 62, 36, 255);
                g.lineWidth = 1.5;
                g.moveTo(5, -8);
                g.lineTo(5, -20);
                g.stroke();
                g.fillColor = new Color(236, 120, 40, 255);
                g.circle(5, -22, 3);
                g.fill();
                break;
            default:
                break;
        }
    }

    update(elapsed: number): boolean {
        const f = clamp01(elapsed / this.durationSec);
        for (const u of this.units) {
            const p = clamp01((f - u.lag) / (1 - this.lagMax));
            const at = pointAt(this.pts, this.cum, this.total, p);
            const moving = p > 0 && p < 1;
            const bob = moving ? Math.sin(elapsed * 13 + u.lag * 40) * 1.4 : 0;
            u.item.node.setPosition(at.x, at.y + bob, 0);
            u.item.node.setScale(at.dir, 1, 1);
            u.item.node.active = p < 1;
        }
        return f >= 1;
    }

    dispose(): void {
        for (const u of this.units) {
            u.item.node.active = false;
            this.ctx.soldiers.release(u.item);
        }
        this.units.length = 0;
    }
}
