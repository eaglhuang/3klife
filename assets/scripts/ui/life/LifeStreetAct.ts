/**
 * LifeStreetAct — data driven street interaction of two people (pure logic, no cc)
 *
 * Both data files (the small acts and the duo skits) compile into one script shape.
 * x is in "units" (distance between the two start spots), y is a fraction of body height.
 * sampleAct(script, t) gives each side's pose and the props to draw; it keeps no state.
 */
export type ActSide = 'A' | 'B';
export type ActMove = 'walk' | 'hop' | 'idle' | 'turn' | 'squash' | 'tilt';
export type ActFacing = 1 | -1;

export interface ActStep {
    readonly t: number;
    readonly dur: number;
    readonly who: readonly ActSide[];
    readonly move: ActMove;
    readonly dx: number;
    readonly dy: number;
    readonly sx: number;
    readonly sy: number;
    readonly repeat: number;
    /** degrees, positive = lean forward */
    readonly tilt: number;
    /** 0..1 darken; stays until the end once set */
    readonly shade: number;
    /** facing from this step on */
    readonly face: ActFacing | null;
    /** head emote key while the step runs */
    readonly emote: string | null;
    /** head bubble style and effect name: room for later art */
    readonly bubble: string;
    readonly fx: string | null;
}

export interface ActProp {
    readonly icon: string;
    readonly t: number;
    readonly dur: number;
    /** [x units around the pair centre, height as fraction of body height] */
    readonly from: readonly [number, number];
    readonly to: readonly [number, number];
    readonly arc: number;
}

export interface ActScript {
    readonly id: string;
    readonly relation: string;
    readonly durationSec: number;
    readonly start: Readonly<Record<ActSide, { readonly x: number; readonly face: ActFacing }>>;
    readonly steps: readonly ActStep[];
    readonly props: readonly ActProp[];
}

export interface ActPose {
    x: number;
    y: number;
    sx: number;
    sy: number;
    tilt: number;
    shade: number;
    face: ActFacing;
    emote: string | null;
    bubble: string;
    fx: string | null;
}

export interface ActPropView { key: string; icon: string; x: number; y: number }
export interface ActFrame { A: ActPose; B: ActPose; props: ActPropView[] }

export interface RawStep {
    t: number; dur: number; who?: string[]; actors?: string[]; move?: string; action?: string;
    dx?: number; dy?: number; sx?: number; sy?: number; repeat?: number; tilt?: number; shade?: number;
    face?: string; emote?: string; icon?: string | null; bubble?: string; fx?: string;
}

export interface ActData {
    readonly unitBodies: number;
    readonly leadInSec: number;
    readonly start: Record<string, { x: number; face: string }>;
    readonly emotes: Record<string, string>;
    readonly props: Record<string, string | null>;
    readonly duoMoves: Record<string, string>;
    readonly duoIcons: Record<string, string>;
    readonly acts: readonly { id: string; durationSec: number; steps: RawStep[]; props: { icon: string; t: number; dur: number; from: number[]; to: number[]; arc: number }[] }[];
}

export interface DuoData {
    readonly items: readonly { id: string; relation: string; durationSec: number; start: Record<string, { x: number; face: string }>; steps: RawStep[] }[];
}

const facing = (f: string): ActFacing => (f === 'left' ? -1 : 1);

function compileStart(s: Record<string, { x: number; face: string }>): ActScript['start'] {
    return { A: { x: s.A.x, face: facing(s.A.face) }, B: { x: s.B.x, face: facing(s.B.face) } };
}

function compileStep(r: RawStep, move: string, emote: string | null): ActStep {
    return {
        t: r.t, dur: r.dur, who: (r.who ?? r.actors ?? []) as ActSide[], move: move as ActMove,
        dx: r.dx ?? 0, dy: r.dy ?? 0, sx: r.sx ?? 1, sy: r.sy ?? 1, repeat: Math.max(1, r.repeat ?? 1),
        tilt: r.tilt ?? 0, shade: r.shade ?? 0, face: r.face ? facing(r.face) : null,
        emote, bubble: r.bubble ?? 'thought', fx: r.fx ?? null,
    };
}

/** The small acts. An act that needs a prop without art is left out (see missingActProps). */
export function compileActs(data: ActData): ActScript[] {
    return data.acts
        .filter((a) => a.props.every((p) => !!data.props[p.icon]))
        .map((a) => ({
            id: a.id, relation: '', durationSec: a.durationSec, start: compileStart(data.start),
            steps: a.steps.map((s) => compileStep(s, s.move ?? 'idle', s.emote ? data.emotes[s.emote] ?? null : null)),
            props: a.props.map((p) => ({ icon: data.props[p.icon]!, t: p.t, dur: p.dur, from: [p.from[0], p.from[1]] as const, to: [p.to[0], p.to[1]] as const, arc: p.arc })),
        }));
}

export function missingActProps(data: ActData): { act: string; props: string[] }[] {
    return data.acts
        .map((a) => ({ act: a.id, props: a.props.map((p) => p.icon).filter((k) => !data.props[k]) }))
        .filter((m) => m.props.length > 0);
}

/** The duo skits, read as delivered; their words are translated by the tables in ActData. */
export function compileDuoSkits(duo: DuoData, data: ActData): ActScript[] {
    return duo.items.map((d) => ({
        id: d.id, relation: d.relation, durationSec: d.durationSec, start: compileStart(d.start), props: [],
        steps: d.steps.map((s) => compileStep(s, data.duoMoves[s.action ?? ''] ?? 'idle', s.icon ? data.duoIcons[s.icon] ?? null : null)),
    }));
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (k: number): number => k * k * (3 - 2 * k);

function samplePose(script: ActScript, side: ActSide, time: number): ActPose {
    const p: ActPose = { x: script.start[side].x, y: 0, sx: 1, sy: 1, tilt: 0, shade: 0, face: script.start[side].face, emote: null, bubble: 'thought', fx: null };
    for (const s of script.steps) {
        if (time < s.t || s.who.indexOf(side) < 0) continue;
        const k = clamp01((time - s.t) / s.dur);
        const on = time < s.t + s.dur;
        const wave = on ? Math.abs(Math.sin(k * Math.PI * s.repeat)) : 0;
        if (s.face !== null) p.face = s.face;
        p.shade = Math.max(p.shade, s.shade * k);
        if (s.move === 'walk') {
            p.x += s.dx * ease(k);
            // little steps while moving
            if (on && s.dx !== 0) p.y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.03;
        } else if (s.move === 'hop') {
            p.x += s.dx * (on ? k : 0);
            p.y += s.dy * wave;
        } else if (s.move === 'squash') {
            p.sx *= 1 + (s.sx - 1) * wave;
            p.sy *= 1 + (s.sy - 1) * wave;
        } else if (s.move === 'tilt' && on) {
            p.tilt += s.tilt * ease(clamp01(Math.min(k, 1 - k) * 4));
        }
        if (on && s.emote) { p.emote = s.emote; p.bubble = s.bubble; }
        if (on && s.fx) p.fx = s.fx;
    }
    return p;
}

export function sampleAct(script: ActScript, time: number): ActFrame {
    const props: ActPropView[] = [];
    script.props.forEach((p, i) => {
        if (time < p.t || time >= p.t + p.dur) return;
        const k = ease(clamp01((time - p.t) / (p.dur * 0.6)));
        props.push({
            key: `prop${i}`, icon: p.icon,
            x: p.from[0] + (p.to[0] - p.from[0]) * k,
            y: p.from[1] + (p.to[1] - p.from[1]) * k + Math.sin(k * Math.PI) * p.arc,
        });
    });
    return { A: samplePose(script, 'A', time), B: samplePose(script, 'B', time), props };
}

/** Farthest distance from the pair centre either side reaches, in units. */
export function actHalfSpan(script: ActScript): number {
    let max = 0;
    for (let t = 0; t <= script.durationSec; t += 0.1) {
        const f = sampleAct(script, t);
        max = Math.max(max, Math.abs(f.A.x), Math.abs(f.B.x));
    }
    return max;
}
