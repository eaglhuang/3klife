// @spec-source → 生活技能專屬玩法企劃表 calligraphy（寫字）；PROG-2-12013
/**
 * CalligraphyPlay — 寫字「筆走龍蛇」
 * 字帖上有三筆，每筆要「按住運筆、放開收筆」，按住的時長必須落在字帖標示的帶內（太短、太長都會歪）。
 * 按住會消耗墨量，墨乾了筆斷（這筆算歪並要重蘸）；空檔點「蘸墨」補滿墨。
 * 三筆都穩且墨不斷算成功；兩筆穩算平手；其餘失敗。30 秒內沒寫完算失敗。
 * 專屬變化：每局字帖的三筆長度隨機，帶寬也隨機。
 */
import tuning from '../../../../../resources/data/skill-play-calligraphy.json';
import type { ArtPart, PlayControl, PlayView, PartState, PlayResult, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const STROKES = 3;
/** 數值換算：時長 2 秒＝滿格 */
export const STROKE_SCALE = 2;
const INK_DRAIN = 0.25;
const DUR = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'script_sheet', sprite: 'life/skill-art/popups/calligraphy', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1, missingArt: '寫字彈出插圖（字帖與硯台）' },
    { id: 'guide', slot: 'target', shape: 'stroke_guide', source: 'vector', fx: 0.1, fy: 0.3, fw: 0.8, fh: 0.4, missingArt: '字帖筆劃（虛線描紅，標出帶寬）' },
    { id: 'ink', slot: 'target', shape: 'ink_gauge', source: 'vector', fx: 0.02, fy: 0.1, fw: 0.07, fh: 0.8, missingArt: '墨量條' },
    { id: 'brush', slot: 'tool', shape: 'brush', source: 'vector', partSprite: 'life/skill-art/play/brush', fx: 0.1, fy: 0.08, fw: 0.1, fh: 0.2, missingArt: '毛筆（筆鋒、筆桿，兩幀）' },
    { id: 'bloom', slot: 'feedback', shape: 'ink_bloom', source: 'vector', fx: 0.1, fy: 0.3, fw: 0.8, fh: 0.4, missingArt: '墨暈（穩筆與歪筆兩色）' },
];
const controls: PlayControl[] = [
    { id: 'brush', labelKey: 'life.play.calligraphy.brush', kind: 'hold', shape: 'brush', fx: 0.05, fy: 0.05, fw: 0.9, fh: 0.9 },
    { id: 'dip', labelKey: 'life.play.calligraphy.dip', kind: 'tap', shape: 'ink_pot', fx: 0.84, fy: 0.02, fw: 0.14, fh: 0.14, tint: 'black' },
];

export const CALLIGRAPHY_DEF: SkillPlayDef = {
    skillId: 'calligraphy', nameKey: 'life.play.calligraphy.name', hintKey: 'life.play.calligraphy.hint',
    coreOp: '按住運筆、放開收筆，按住時長要落在字帖的帶內',
    twist: '字帖三筆長度與帶寬隨機；墨會乾，要蘸墨',
    expGame: 'calligraphy', durationSec: DUR, art, controls,
};

class CalligraphyInstance implements SkillPlayInstance {
    private t = 0;
    private readonly lo: number[] = [];
    private readonly hi: number[] = [];
    private stroke = 0;
    private ink = 1;
    private held = 0;
    private holding = false;
    /** 墨斷後必須先放開才能再按 */
    private needRelease = false;
    private clean = 0;
    private inkBroke = false;
    private lastGood: boolean | null = null;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        for (let k = 0; k < STROKES; k++) {
            const lo = tuning.bandStartMin + rng() * 0.6;
            this.lo.push(lo);
            this.hi.push(lo + tuning.bandSec);
        }
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.holding) {
            this.held += dt;
            this.ink = Math.max(0, this.ink - INK_DRAIN * dt);
            if (this.ink <= 0) {
                this.inkBroke = true;
                this.holding = false;
                this.needRelease = true;
                this.endStroke(false);
            }
        }
        if (this.t >= DUR) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'dip') {
            if (down && !this.holding) this.ink = 1;
            return;
        }
        if (id !== 'brush') return;
        if (!down) {
            if (this.holding) {
                this.holding = false;
                this.endStroke(this.held >= this.lo[this.stroke] && this.held <= this.hi[this.stroke]);
            }
            this.needRelease = false;
            return;
        }
        if (this.holding || this.needRelease) return;
        this.holding = true;
        this.held = 0;
    }

    private endStroke(good: boolean): void {
        this.lastGood = good;
        if (good) this.clean += 1;
        this.held = 0;
        this.stroke += 1;
        if (this.stroke >= STROKES) {
            const outcome = this.clean === STROKES && !this.inkBroke ? 'success' : this.clean >= 2 ? 'draw' : 'fail';
            this.finish('strokes', outcome);
        }
    }

    private finish(why: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? clamp(this.ink + 0.3, 0, 1) * 0.6 : outcome === 'draw' ? 0.15 : 0;
        this.done = { outcome, bonusRatio: clamp(bonus, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const s = Math.min(this.stroke, STROKES - 1);
        const progress = clamp(this.held / STROKE_SCALE, 0, 1);
        const parts: PartState[] = [
            { id: 'guide', value: this.lo[s] / STROKE_SCALE, value2: this.hi[s] / STROKE_SCALE },
            { id: 'ink', value: this.ink },
            { id: 'brush', dx: progress * 0.8, dy: 0, value: progress, visible: this.stroke < STROKES },
            { id: 'bloom', visible: this.lastGood !== null, tint: this.lastGood ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.calligraphy.status', statusArgs: [String(Math.min(this.stroke + 1, STROKES))],
            progress: clamp(this.stroke / STROKES, 0, 1),
            twistKey: 'life.play.calligraphy.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const CALLIGRAPHY_ENTRY: SkillPlayEntry = { def: CALLIGRAPHY_DEF, create: (rng) => new CalligraphyInstance(rng) };
