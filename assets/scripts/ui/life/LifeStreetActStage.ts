/**
 * LifeStreetActStage — which pairs are acting on the street, and where (pure logic, no cc)
 *
 *  - At most ACT_MAX_PAIRS pairs at once; a person is in one pair only.
 *  - A pair never starts over another pair, over an avoid box (round buttons, name tags) or out of view.
 *  - A pair stops at once when one of the two becomes busy (clicked, skit, work shift).
 *  - Emotes and props that would cover an avoid box are dropped for that frame.
 * Coordinates are the street's: x centre, y at the feet, y up.
 */
import { actHalfSpan, sampleAct } from './LifeStreetAct';
import type { ActFacing, ActScript, ActSide } from './LifeStreetAct';

export const ACT_MAX_PAIRS = 2;
/** smallest head emote diameter in px */
export const ACT_EMOTE_MIN_PX = 40;

export interface ActRect { x: number; y: number; w: number; h: number }
export interface ActPerson {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly bodyW: number;
    readonly bodyH: number;
    readonly facing: ActFacing;
}
export interface ActWorld {
    viewL: number;
    viewR: number;
    viewTop: number;
    avoid: readonly ActRect[];
    isBusy: (id: string) => boolean;
}

export interface ActActorView {
    id: string;
    x: number;
    /** feet on the ground; hop is separate */
    y: number;
    hop: number;
    sx: number;
    sy: number;
    tilt: number;
    shade: number;
    face: ActFacing;
    emote: { name: string; bubble: string; x: number; y: number; r: number } | null;
    fx: string | null;
}
export interface ActItemView { key: string; icon: string; x: number; y: number; size: number }
export interface ActPairView { key: string; actors: ActActorView[]; items: ActItemView[] }
/** where a person is left when the pair ends or is cut */
export interface ActRelease { id: string; x: number; y: number; face: ActFacing; done: boolean }

interface Pair {
    key: string;
    script: ActScript;
    people: Record<ActSide, ActPerson>;
    t: number;
    unit: number;
    cx: number;
    y: number;
    box: ActRect;
    last: ActActorView[];
}

const SIDES: readonly ActSide[] = ['A', 'B'];

function hits(a: ActRect, b: ActRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** radius of the emote itself, so its diameter is never below ACT_EMOTE_MIN_PX */
export function actEmoteRadius(bodyH: number): number {
    return Math.max(ACT_EMOTE_MIN_PX / 2, Math.round(bodyH * 0.13));
}

export class LifeStreetActStage {
    private pairs: Pair[] = [];
    private released: ActRelease[] = [];
    private seq = 0;

    public constructor(private readonly unitBodies: number, private readonly leadInSec: number) {}

    public get count(): number { return this.pairs.length; }

    public isActing(id: string): boolean {
        return this.pairs.some((p) => p.people.A.id === id || p.people.B.id === id);
    }

    /** a ends up left of b after the lead-in. false = not started. */
    public start(script: ActScript, a: ActPerson, b: ActPerson, world: ActWorld): boolean {
        if (this.pairs.length >= ACT_MAX_PAIRS || a.id === b.id) return false;
        if ([a, b].some((p) => this.isActing(p.id) || world.isBusy(p.id))) return false;
        const bodyW = Math.max(a.bodyW, b.bodyW);
        const bodyH = Math.max(a.bodyH, b.bodyH);
        const unit = bodyW * this.unitBodies;
        const half = actHalfSpan(script) * unit + bodyW / 2;
        if (world.viewR - world.viewL < half * 2) return false;
        const cx = Math.max(world.viewL + half, Math.min(world.viewR - half, (a.x + b.x) / 2));
        const y = (a.y + b.y) / 2;
        const box = { x: cx - half, y, w: half * 2, h: bodyH + actEmoteRadius(bodyH) * 3 };
        if (box.y + box.h > world.viewTop) return false;
        if (world.avoid.some((r) => hits(box, r))) return false;
        if (this.pairs.some((p) => hits(box, p.box))) return false;
        this.pairs.push({ key: `act${++this.seq}`, script, people: { A: a, B: b }, t: 0, unit, cx, y, box, last: [] });
        return true;
    }

    public stopActor(id: string): void {
        this.cut((p) => p.people.A.id === id || p.people.B.id === id);
    }

    public stopAll(): void {
        this.cut(() => true);
    }

    /** people who left a pair since the last call */
    public takeReleased(): ActRelease[] {
        const out = this.released;
        this.released = [];
        return out;
    }

    public tick(dt: number, world: ActWorld): ActPairView[] {
        this.cut((p) => world.isBusy(p.people.A.id) || world.isBusy(p.people.B.id));
        const views: ActPairView[] = [];
        const keep: Pair[] = [];
        for (const p of this.pairs) {
            p.t += dt;
            if (p.t >= this.leadInSec + p.script.durationSec) {
                const end = sampleAct(p.script, p.script.durationSec);
                for (const s of SIDES) this.released.push({ id: p.people[s].id, x: p.cx + end[s].x * p.unit, y: p.y, face: end[s].face, done: true });
                continue;
            }
            keep.push(p);
            views.push(this.view(p, world));
        }
        this.pairs = keep;
        return views;
    }

    private cut(match: (p: Pair) => boolean): void {
        this.pairs = this.pairs.filter((p) => {
            if (!match(p)) return true;
            for (const s of SIDES) {
                const who = p.people[s];
                const seen = p.last.find((v) => v.id === who.id);
                this.released.push({ id: who.id, x: seen?.x ?? who.x, y: seen?.y ?? who.y, face: seen?.face ?? who.facing, done: false });
            }
            return false;
        });
    }

    private view(p: Pair, world: ActWorld): ActPairView {
        const leading = p.t < this.leadInSec;
        const k = leading ? p.t / this.leadInSec : 1;
        const frame = sampleAct(p.script, Math.max(0, p.t - this.leadInSec));
        const clear = (x: number, y: number, r: number): boolean => y + r <= world.viewTop && !world.avoid.some((a) => hits({ x: x - r, y: y - r, w: r * 2, h: r * 2 }, a));
        const actors = SIDES.map((s): ActActorView => {
            const who = p.people[s];
            const pose = frame[s];
            const tx = p.cx + pose.x * p.unit;
            const x = who.x + (tx - who.x) * k;
            const y = who.y + (p.y - who.y) * k;
            const hop = leading ? Math.abs(Math.sin(k * Math.PI * 3)) * who.bodyH * 0.03 : pose.y * who.bodyH;
            const face: ActFacing = leading && Math.abs(tx - who.x) > 1 ? (tx > who.x ? 1 : -1) : pose.face;
            const r = actEmoteRadius(who.bodyH);
            const ey = y + hop + who.bodyH + r * 1.6;
            const emote = !leading && pose.emote && clear(x, ey, r * 1.35) ? { name: pose.emote, bubble: pose.bubble, x, y: ey, r } : null;
            return { id: who.id, x, y, hop, sx: pose.sx, sy: pose.sy, tilt: pose.tilt, shade: pose.shade, face, emote, fx: leading ? null : pose.fx };
        });
        p.last = actors;
        const bodyH = Math.max(p.people.A.bodyH, p.people.B.bodyH);
        const size = Math.max(ACT_EMOTE_MIN_PX, Math.round(bodyH * 0.24));
        const items = leading ? [] : frame.props
            .map((i): ActItemView => ({ key: i.key, icon: i.icon, x: p.cx + i.x * p.unit, y: p.y + i.y * bodyH, size }))
            .filter((i) => clear(i.x, i.y, size / 2));
        return { key: p.key, actors, items };
    }
}
