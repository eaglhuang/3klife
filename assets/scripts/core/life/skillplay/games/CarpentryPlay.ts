// @spec-source → 生活技能專屬玩法企劃表 carpentry（木匠）；PROG-2-12013
/**
 * CarpentryPlay — 木匠「刨木鋸榫」
 * 按住「拉鋸」沿墨線往右推，鋸片要跟著墨線的彎曲走（用「上調／下調」微調鋸片）。鋸片偏離墨線太多就卡鋸，要先調回來。
 * 專屬變化：每局隨機墨線彎度（直線、微彎、大彎）與隨機節疤位置，碰到節疤推得慢。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const SAW_JAM_DEV = 0.22;
export const SAW_PUSH_PER_SEC = 0.12;
export const SAW_NUDGE = 0.1;
const KNOT_SLOW = 0.45;
const KNOT_HALF_WIDTH = 0.05;

/** 墨線在 x（0～1）處的偏移量（鋸片應該走的位置） */
export function inkAt(curve: { amp: number; freq: number; phase: number }, x: number): number {
    return curve.amp * Math.sin(2 * Math.PI * curve.freq * x + curve.phase);
}

export const SAW_CURVES = [
    { id: 'straight', amp: 0.04 },
    { id: 'gentle', amp: 0.16 },
    { id: 'wavy', amp: 0.28 },
] as const;

/** 依 rng 產生本局的墨線與節疤（rng 呼叫順序固定，測試可重建） */
export function sawSetup(rng: () => number): { curveId: string; amp: number; freq: number; phase: number; knots: number[] } {
    const c = SAW_CURVES[Math.floor(rng() * SAW_CURVES.length) % SAW_CURVES.length];
    const freq = 0.8 + rng() * 0.6;
    const phase = rng() * Math.PI * 2;
    const knots = [0.2 + rng() * 0.6, 0.2 + rng() * 0.6];
    return { curveId: c.id, amp: c.amp, freq, phase, knots };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/carpentry', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'board', slot: 'target', shape: 'carving_block', source: 'vector', fx: 0.08, fy: 0.25, fw: 0.84, fh: 0.42, missingArt: '木板（長條木料，有木紋）' },
    { id: 'ink', slot: 'target', shape: 'ink_line', source: 'vector', fx: 0.1, fy: 0.4, fw: 0.8, fh: 0.2, missingArt: '墨線（墨斗彈出的線，會彎）' },
    { id: 'knot1', slot: 'target', shape: 'knot', source: 'vector', fx: 0.1, fy: 0.5, fw: 0.06, fh: 0.08, missingArt: '節疤（木紋中的圓形疤）' },
    { id: 'knot2', slot: 'target', shape: 'knot', source: 'vector', fx: 0.1, fy: 0.3, fw: 0.06, fh: 0.08 },
    { id: 'saw', slot: 'tool', shape: 'saw', source: 'vector', fx: 0.06, fy: 0.62, fw: 0.2, fh: 0.22, missingArt: '鋸子（木柄手鋸，Q 版）' },
    { id: 'chips', slot: 'feedback', shape: 'wood_chip', source: 'vector', fx: 0.5, fy: 0.28, fw: 0.22, fh: 0.14, missingArt: '木屑（鋸下來的碎屑）' },
];

const controls: PlayControl[] = [
    { id: 'saw', labelKey: 'life.play.carpentry.saw', kind: 'hold', shape: 'button', fx: 0.04, fy: 0.02, fw: 0.3, fh: 0.2, tint: 'good' },
    { id: 'up', labelKey: 'life.play.carpentry.up', kind: 'tap', shape: 'button', fx: 0.38, fy: 0.02, fw: 0.28, fh: 0.2, tint: 'ok' },
    { id: 'down', labelKey: 'life.play.carpentry.down', kind: 'tap', shape: 'button', fx: 0.7, fy: 0.02, fw: 0.28, fh: 0.2, tint: 'ok' },
];

export const SAW_DEF: SkillPlayDef = {
    skillId: 'carpentry', nameKey: 'life.play.carpentry.name', hintKey: 'life.play.carpentry.hint',
    coreOp: '按住拖動鋸子沿墨線推，鋸片偏離墨線太多就卡鋸',
    twist: '每局隨機墨線彎度（直、微彎、大彎）與節疤位置；碰到節疤推得慢',
    expGame: 'smithing', durationSec: 30, art, controls,
};

class CarpentryInstance implements SkillPlayInstance {
    private t = 0;
    private x = 0;
    private h = 0;
    private sawDown = false;
    private jammed = false;
    private jams = 0;
    private done: PlayResult | null = null;
    private readonly curve: { amp: number; freq: number; phase: number };
    private readonly knots: number[];
    private readonly curveId: string;

    constructor(rng: () => number) {
        const s = sawSetup(rng);
        this.curve = { amp: s.amp, freq: s.freq, phase: s.phase };
        this.knots = s.knots;
        this.curveId = s.curveId;
    }

    private deviation(): number {
        return Math.abs(this.h - inkAt(this.curve, this.x));
    }

    private onKnot(): boolean {
        return this.knots.some((k) => Math.abs(this.x - k) < KNOT_HALF_WIDTH);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        const dev = this.deviation();
        const jamNow = dev > SAW_JAM_DEV;
        if (jamNow && !this.jammed && this.sawDown) this.jams += 1;
        this.jammed = jamNow;
        if (this.sawDown && !this.jammed) {
            const rate = SAW_PUSH_PER_SEC * (this.onKnot() ? KNOT_SLOW : 1);
            this.x = Math.min(1, this.x + rate * dt);
            if (this.x >= 1) { this.finish('done'); return; }
        }
        if (this.t >= SAW_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'saw') { this.sawDown = down; return; }
        if (!down) return;
        if (id === 'up') this.h = clamp(this.h - SAW_NUDGE, -1, 1);
        else if (id === 'down') this.h = clamp(this.h + SAW_NUDGE, -1, 1);
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.jams <= 1 ? 'success' : this.jams <= 3 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.x - this.jams * 0.1, 0, 1), endedBy: why === 'done' && this.jams > 3 ? 'stuck' : why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'ink', value: this.curve.amp * 2 + 0.2 },
            { id: 'knot1', dx: this.knots[0] * 0.8 },
            { id: 'knot2', dx: this.knots[1] * 0.8 },
            { id: 'saw', dx: this.x * 0.7, dy: -this.h * 0.25, tint: this.jammed ? 'bad' : 'none' },
            { id: 'chips', visible: this.sawDown && !this.jammed && !this.done, value: this.x },
        ];
        return {
            parts,
            statusKey: 'life.play.carpentry.status', statusArgs: [String(Math.round(this.x * 100)), String(this.jams)],
            progress: this.x,
            twistKey: `life.play.carpentry.twist.${this.curveId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SAW_ENTRY: SkillPlayEntry = { def: SAW_DEF, create: (rng) => new CarpentryInstance(rng) };
