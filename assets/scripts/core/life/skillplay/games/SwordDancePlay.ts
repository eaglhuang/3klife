// @spec-source → 生活技能專屬玩法企劃表 sword_dance（舞劍的）；PROG-2-12013
/**
 * SwordDancePlay — 劍舞「跟拍連招」
 * 畫面中央的箭頭指示下一招的方向（上、右、下、左），跟著節拍線走到拍點時按對應方向鍵出劍。
 * 專屬變化：招式序列隨機；中途換拍（節拍變快）。拍點準確得滿分、稍偏得半分；拍點附近出錯招算失手，八招總分達標過關。
 */
import tuning from '../../../../../resources/data/skill-play-sword_dance.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const SWORD_MOVES = 8;
export const SWORD_SUCCESS_SCORE: number = tuning.successScore;
export const SWORD_DRAW_SCORE: number = tuning.drawScore;
const BEAT_FIRST = 0.9;
const BEAT_SLOW = 0.9;
const BEAT_FAST = 0.65;
const SWAP_AT = 4;
const WINDOW: number = tuning.window;
const PERFECT: number = tuning.perfect;
const DIR_KEYS = ['dir_up', 'dir_right', 'dir_down', 'dir_left'];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/sword_dance', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'cue', slot: 'target', shape: 'dir_cue', source: 'vector', fx: 0.38, fy: 0.5, fw: 0.24, fh: 0.3, missingArt: '方向提示（劍尖指向的圓環箭頭）' },
    { id: 'beat', slot: 'target', shape: 'beat_line', source: 'vector', fx: 0.04, fy: 0.84, fw: 0.92, fh: 0.08, missingArt: '節拍線（鼓點刻度，拍點到達時亮起）' },
    { id: 'blade', slot: 'tool', shape: 'sword_blade', source: 'vector', fx: 0.4, fy: 0.22, fw: 0.2, fh: 0.4, missingArt: '劍（Q 版長劍，握在身前）' },
    { id: 'glow', slot: 'feedback', shape: 'sword_glow', source: 'vector', fx: 0.3, fy: 0.25, fw: 0.4, fh: 0.5, missingArt: '劍光（弧形光帶，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'dir_up', labelKey: 'life.play.sword_dance.up', kind: 'tap', shape: 'sword_blade', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'dir_right', labelKey: 'life.play.sword_dance.right', kind: 'tap', shape: 'sword_blade', fx: 0.68, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'dir_down', labelKey: 'life.play.sword_dance.down', kind: 'tap', shape: 'sword_blade', fx: 0.36, fy: 0.2, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'dir_left', labelKey: 'life.play.sword_dance.left', kind: 'tap', shape: 'sword_blade', fx: 0.04, fy: 0.2, fw: 0.28, fh: 0.16, tint: 'ok' },
];

export const SWORD_DEF: SkillPlayDef = {
    skillId: 'sword_dance', nameKey: 'life.play.sword_dance.name', hintKey: 'life.play.sword_dance.hint2',
    coreOp: '依箭頭順序點方向，踩準拍點',
    twist: '招式序列隨機；第五招起中途換拍，節拍變快',
    expGame: 'timing', durationSec: 30, art, controls,
};

/** 方向索引：0 上、1 右、2 下、3 左 */
class SwordDanceInstance implements SkillPlayInstance {
    private t = 0;
    private readonly seq: number[] = [];
    private readonly beatAt: number[] = [];
    private move = 0;
    private score = 0;
    private lastGood = 0;
    private lastFlash = 0;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        for (let i = 0; i < SWORD_MOVES; i++) this.seq.push(Math.floor(this.rng() * 4) % 4);
        let at = BEAT_FIRST;
        for (let i = 0; i < SWORD_MOVES; i++) {
            this.beatAt.push(at);
            at += i + 1 >= SWAP_AT ? BEAT_FAST : BEAT_SLOW;
        }
    }

    /** 目前應按的方向 */
    currentDir(): number { return this.move < SWORD_MOVES ? this.seq[this.move] : -1; }

    /** 目前拍點進度 0～1（1＝正在拍點上） */
    beatProgress(): number {
        if (this.move >= SWORD_MOVES) return 0;
        const prev = this.move === 0 ? 0 : this.beatAt[this.move - 1];
        const span = this.beatAt[this.move] - prev;
        return clamp(1 - (this.beatAt[this.move] - this.t) / Math.max(0.01, span), 0, 1);
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.lastFlash = Math.max(0, this.lastFlash - dt);
        while (this.move < SWORD_MOVES && this.t > this.beatAt[this.move] + WINDOW) { this.move += 1; this.lastGood = 0; }
        if (this.move >= SWORD_MOVES) this.finish('clear');
        else if (this.t > 30) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || this.move >= SWORD_MOVES) return;
        const k = DIR_KEYS.indexOf(id);
        if (k < 0) return;
        const gap = Math.abs(this.t - this.beatAt[this.move]);
        if (gap > WINDOW) return;
        if (k !== this.seq[this.move]) {
            // 拍點附近出錯招：這一招直接失手
            this.lastGood = 0;
            this.move += 1;
            return;
        }
        const pts = gap <= PERFECT ? 1 : 0.5;
        this.score += pts;
        this.lastGood = pts;
        this.lastFlash = 0.3;
        this.move += 1;
    }

    private finish(why: string): void {
        const outcome = this.score >= SWORD_SUCCESS_SCORE ? 'success' : this.score >= SWORD_DRAW_SCORE ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.score / SWORD_MOVES, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const dir = this.currentDir();
        const parts: PartState[] = [
            { id: 'cue', visible: dir >= 0, value: dir >= 0 ? dir / 4 : 0 },
            { id: 'beat', value: this.beatProgress(), tint: this.beatProgress() > 0.9 ? 'good' : 'none' },
            { id: 'blade', value: dir >= 0 ? dir / 4 : 0 },
            { id: 'glow', visible: this.lastFlash > 0, tint: this.lastGood === 1 ? 'good' : 'ok' },
        ];
        const changed = this.move >= SWAP_AT - 1 && this.move < SWORD_MOVES;
        return {
            parts,
            statusKey: 'life.play.sword_dance.status', statusArgs: [String(Math.min(this.move + 1, SWORD_MOVES)), String(SWORD_MOVES), String(this.score)],
            twistKey: changed ? 'life.play.sword_dance.twist.fast' : 'life.play.sword_dance.twist.slow', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SWORD_ENTRY: SkillPlayEntry = { def: SWORD_DEF, create: (rng) => new SwordDanceInstance(rng) };
