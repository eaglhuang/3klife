// @spec-source → 生活技能專屬玩法企劃表 rope（編繩）；PROG-2-12013
/**
 * RopePlay — 編繩「搓繩編股」
 * 左、右兩顆鈕要一緊一鬆交替點（左右左右…）；同一邊連點會打結，要退回一截重搓；時間內沒搓完就失敗。
 * 搓到一半前後會斷股，斷了要在兩秒內點「補股」，沒補上就永久少一股。
 * 專屬變化：每局隨機繩股數（3 或 4 股），繩越多股要搓越久。
 */
import tuning from '../../../../../resources/data/skill-play-rope.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const ROPE_MEND_SEC = 2;
export const ROPE_STRANDS = [3, 4] as const;

export function ropeTarget(strands: number): number {
    return strands >= 4 ? tuning.twistsByStrand[4] : tuning.twistsByStrand[3];
}

/** 依 rng 決定股數與兩次斷股的進度門檻（呼叫順序固定） */
export function ropeSetup(rng: () => number): { strands: number; breakAt: number[] } {
    const strands = ROPE_STRANDS[Math.floor(rng() * ROPE_STRANDS.length) % ROPE_STRANDS.length];
    const total = ropeTarget(strands);
    const a = Math.round(total * (0.25 + rng() * 0.1));
    const b = Math.round(total * (0.6 + rng() * 0.1));
    return { strands, breakAt: [a, b] };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'ring', slot: 'target', shape: 'rope_ring', source: 'vector', fx: 0.2, fy: 0.22, fw: 0.6, fh: 0.5, missingArt: '繩圈進度（繩圈，外圈顯示長度）' },
    { id: 'strand', slot: 'tool', shape: 'rope_strand', source: 'vector', fx: 0.3, fy: 0.42, fw: 0.4, fh: 0.2, missingArt: '麻股（搓好的麻繩，兩股）' },
    { id: 'fiber', slot: 'feedback', shape: 'hemp_fiber', source: 'vector', fx: 0.34, fy: 0.5, fw: 0.32, fh: 0.16, missingArt: '麻屑（斷股飛出的麻絲）' },
];

const controls: PlayControl[] = [
    { id: 'left', labelKey: 'life.play.rope.left', kind: 'tap', shape: 'button', fx: 0.04, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
    { id: 'right', labelKey: 'life.play.rope.right', kind: 'tap', shape: 'button', fx: 0.36, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
    { id: 'mend', labelKey: 'life.play.rope.mend', kind: 'tap', shape: 'button', fx: 0.68, fy: 0.02, fw: 0.28, fh: 0.2, tint: 'bad' },
];

export const ROPE_DEF: SkillPlayDef = {
    skillId: 'rope', nameKey: 'life.play.rope.name', hintKey: 'life.play.rope.hint2',
    coreOp: '左右交替點兩顆鈕，節奏要一緊一鬆交替',
    twist: '每局隨機繩股數（3 或 4 股）；斷股要在兩秒內點補股',
    expGame: 'pack', durationSec: tuning.durationSec, art, controls,
};

class RopeInstance implements SkillPlayInstance {
    private t = 0;
    private progress = 0;
    private last: 'left' | 'right' | null = null;
    private tangles = 0;
    private broken = false;
    private brokenLeft = 0;
    private lost = 0;
    private nextBreak = 0;
    private readonly strands: number;
    private readonly breakAt: number[];
    private readonly total: number;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const s = ropeSetup(rng);
        this.strands = s.strands;
        this.breakAt = s.breakAt;
        this.total = ropeTarget(s.strands);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.broken) {
            this.brokenLeft -= dt;
            if (this.brokenLeft <= 0) { this.broken = false; this.lost += 1; }
        }
        if (this.lost >= 2) { this.finish('snap'); return; }
        if (this.t >= ROPE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (id === 'mend') {
            if (this.broken) this.broken = false;
            return;
        }
        if (id !== 'left' && id !== 'right') return;
        if (this.broken) return;
        if (this.last === null) { this.last = id; return; }
        if (this.last === id) {
            this.tangles += 1;
            this.progress = Math.max(0, this.progress - tuning.tangleCost);
            this.last = id;
            return;
        }
        this.last = id;
        this.progress += 1;
        if (this.nextBreak < this.breakAt.length && this.progress >= this.breakAt[this.nextBreak]) {
            this.nextBreak += 1;
            this.broken = true;
            this.brokenLeft = ROPE_MEND_SEC;
        }
        if (this.progress >= this.total) this.finish('done');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.lost === 0 ? 'success' : this.lost === 1 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.progress / this.total - this.lost * 0.2 - this.tangles * 0.05, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'ring', value: clamp(this.progress / this.total, 0, 1) },
            { id: 'strand', value: this.last === 'right' ? 1 : 0, dx: this.last === 'left' ? -0.03 : this.last === 'right' ? 0.03 : 0, tint: this.broken ? 'bad' : 'oolong' },
            { id: 'fiber', visible: this.broken },
        ];
        return {
            parts,
            statusKey: 'life.play.rope.status', statusArgs: [String(this.progress), String(this.total), String(this.lost)],
            progress: this.total > 0 ? this.progress / this.total : 0,
            twistKey: `life.play.rope.twist.${this.strands}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const ROPE_ENTRY: SkillPlayEntry = { def: ROPE_DEF, create: (rng) => new RopeInstance(rng) };
