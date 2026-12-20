// @spec-source → 生活技能專屬玩法企劃表 paper_making（造紙）；改版「抄紙鋪漿」（總 PM 12/17 審過）
/**
 * PaperPlay — 造紙「抄紙鋪漿」
 * 紙簾裡的漿厚薄不均。按住簾框往哪邊拖，漿就往哪邊流；晃得越多越勻。均勻度過了標線就按「起簾」。
 * 起簾時均勻度 85% 以上成功、70% 以上平手；太早起簾或拖到逾時算失敗，仍依均勻度給小收穫。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const PAPER_GOOD = 0.85;
export const PAPER_OK = 0.7;
const FLOW = 1.2;
const LEVEL = 0.35;
const FRAME = { x: 0.1, y: 0.2, w: 0.66, h: 0.72 };
const cellBox = (i: number): { x: number; y: number; w: number; h: number } => ({ x: FRAME.x + 0.02 + (i % 3) * 0.21, y: FRAME.y + 0.03 + Math.floor(i / 3) * 0.23, w: 0.2, h: 0.2 });

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/paper_making', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'vat', slot: 'target', shape: 'pulp_vat', source: 'vector', fx: 0.04, fy: 0.14, fw: 0.78, fh: 0.84, missingArt: '紙槽水面' },
    { id: 'screen', slot: 'tool', shape: 'paper_screen', source: 'vector', fx: FRAME.x, fy: FRAME.y, fw: FRAME.w, fh: FRAME.h, missingArt: '抄紙簾框' },
    ...Array.from({ length: 9 }, (_, i): ArtPart => { const b = cellBox(i); return { id: `pulp${i}`, slot: 'target', shape: 'pulp_patch', source: 'vector', fx: b.x, fy: b.y, fw: b.w, fh: b.h, missingArt: '紙漿團' }; }),
    { id: 'meter', slot: 'feedback', shape: 'even_meter', source: 'vector', fx: 0.1, fy: 0.03, fw: 0.66, fh: 0.08 },
];
const controls: PlayControl[] = [
    { id: 'shake', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'lift', labelKey: 'life.play.paper3.lift', kind: 'tap', shape: 'button', fx: 0.82, fy: 0.04, fw: 0.16, fh: 0.18, tint: 'good' },
];

export const PAPER_DEF: SkillPlayDef = {
    skillId: 'paper_making', nameKey: 'life.play.paper.name', hintKey: 'life.play.paper3.hint',
    coreOp: '拖動抄紙簾讓漿流勻，過了標線就起簾',
    twist: '每局隨機漿的厚薄分布',
    expGame: 'timing', durationSec: 20, art, controls,
};

/** 均勻度 0..1（全勻＝1） */
export function paperEvenness(a: readonly number[]): number {
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    return clamp(1 - a.reduce((s, v) => s + Math.abs(v - mean), 0) / a.length / mean, 0, 1);
}

class PaperInstance implements SkillPlayInstance {
    private t = 0;
    private readonly pulp: number[];
    private last: { x: number; y: number } | null = null;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        // 一邊厚一邊薄，起始均勻度固定低於 0.6
        const thick = new Set<number>();
        const col = Math.floor(rng() * 3) % 3;
        for (let r = 0; r < 3; r++) thick.add(r * 3 + col);
        this.pulp = Array.from({ length: 9 }, (_, i) => (thick.has(i) ? 1.8 + rng() * 0.4 : 0.35 + rng() * 0.3));
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.t >= PAPER_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'lift') return;
        this.finish('lift');
    }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'shake') return;
        if (d.phase === 'move' && this.last) this.slosh(d.x - this.last.x, d.y - this.last.y);
        this.last = d.phase === 'start' || d.phase === 'move' ? { x: d.x, y: d.y } : null;
    }

    /** 漿往拖的方向流（碰到框邊就堆著），同時整片慢慢攤平 */
    private slosh(dx: number, dy: number): void {
        this.flow(Math.sign(dx), 0, Math.min(0.5, Math.abs(dx) * FLOW));
        this.flow(0, Math.sign(dy), Math.min(0.5, Math.abs(dy) * FLOW));
        const k = Math.min(0.5, (Math.abs(dx) + Math.abs(dy)) * LEVEL);
        const mean = this.pulp.reduce((s, v) => s + v, 0) / 9;
        for (let i = 0; i < 9; i++) this.pulp[i] += (mean - this.pulp[i]) * k;
    }

    private flow(sx: number, sy: number, k: number): void {
        if ((!sx && !sy) || k <= 0) return;
        const move = new Array<number>(9).fill(0);
        for (let i = 0; i < 9; i++) {
            const c = (i % 3) + sx, r = Math.floor(i / 3) + sy;
            if (c < 0 || c > 2 || r < 0 || r > 2) continue;
            const j = r * 3 + c;
            // 只往比較薄的地方流，避免一拖就全堆到牆邊
            const amt = Math.max(0, this.pulp[i] - this.pulp[j]) * k;
            move[i] -= amt;
            move[j] += amt;
        }
        for (let i = 0; i < 9; i++) this.pulp[i] += move[i];
    }

    private finish(why: string): void {
        const e = paperEvenness(this.pulp);
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'lift') outcome = e >= PAPER_GOOD ? 'success' : e >= PAPER_OK ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(e, 0.1, 1), endedBy: why };
    }

    view(): PlayView {
        const e = paperEvenness(this.pulp);
        const parts: PartState[] = this.pulp.map((v, i): PartState => ({ id: `pulp${i}`, value: clamp(v / 2.2, 0, 1) }));
        parts.push({ id: 'meter', value: e, tint: e >= PAPER_GOOD ? 'good' : 'none' });
        return {
            parts,
            statusKey: 'life.play.paper3.status', statusArgs: [String(Math.round(e * 100)), String(Math.round(PAPER_GOOD * 100))],
            twistKey: '', twistArgs: [],
            progress: e,
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PAPER_ENTRY: SkillPlayEntry = { def: PAPER_DEF, create: (rng) => new PaperInstance(rng) };
