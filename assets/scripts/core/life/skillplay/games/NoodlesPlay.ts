// @spec-source → 生活技能專屬玩法企劃表 noodles（煮麵）；PROG-2-12013
/**
 * NoodlesPlay — 拉麵甩條「節奏對上拍子」
 * 按住「拉」把麵條拉長，拉到可折的長度（綠線）後，在拍子點上點「對折」，對折六次麵條不斷。
 * 拉過頭（超過 1.0）麵條就斷了；對折不踩拍子會留下一道裂痕（記失誤）。
 * 專屬變化：每局麵團軟硬隨機；軟的麵條拉得慢，要多拉一會兒。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const NOODLE_FOLDS = 6;
export const NOODLE_READY = 0.8;
export const NOODLE_SNAP = 1.0;
export const BEAT_SEC = 1.0;
/** 拍點前後 0.15 拍內算踩拍 */
export const BEAT_WINDOW = 0.15;
const PULL_BASE = 0.6;
const DURATION = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/noodles', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'noodle', slot: 'target', shape: 'noodle_pull', source: 'vector', fx: 0.06, fy: 0.32, fw: 0.56, fh: 0.4, missingArt: '麵條' },
    { id: 'beat', slot: 'target', shape: 'beat_bar', source: 'vector', fx: 0.06, fy: 0.12, fw: 0.56, fh: 0.12, missingArt: '拍點條' },
    { id: 'hands', slot: 'tool', shape: 'hand', source: 'vector', fx: 0.66, fy: 0.5, fw: 0.3, fh: 0.3, missingArt: '雙手' },
    { id: 'flour', slot: 'feedback', shape: 'flour', source: 'vector', fx: 0.66, fy: 0.12, fw: 0.3, fh: 0.3, missingArt: '麵粉飛揚' },
];
const controls: PlayControl[] = [
    { id: 'pull', labelKey: 'life.play.noodles.pull', kind: 'hold', shape: 'hand', fx: 0.04, fy: 0.04, fw: 0.44, fh: 0.2 },
    { id: 'fold', labelKey: 'life.play.noodles.fold', kind: 'tap', shape: 'noodle', fx: 0.52, fy: 0.04, fw: 0.44, fh: 0.2 },
];

export const NOODLES_DEF: SkillPlayDef = {
    skillId: 'noodles', nameKey: 'life.play.noodles.name', hintKey: 'life.play.noodles.hint',
    coreOp: '按住拉長麵條到綠線，踩著拍子點對折，對折六次不能斷',
    twist: '每局麵團軟硬隨機，軟的拉得慢；拉過頭麵條斷掉，對折不踩拍會留裂痕',
    expGame: 'cooking', durationSec: DURATION, art, controls,
};

class NoodlesInstance implements SkillPlayInstance {
    private t = 0;
    private stretch = 0;
    private pullDown = false;
    private folds = 0;
    private mistakes = 0;
    private done: PlayResult | null = null;
    private readonly pullRate: number;
    private readonly soft: boolean;

    constructor(rng: () => number) {
        const softness = rng();
        this.pullRate = PULL_BASE * (1 - 0.4 * softness);
        this.soft = softness > 0.5;
    }

    /** 拍點相位 0～1（0 為拍點） */
    private get phase(): number { return (this.t % BEAT_SEC) / BEAT_SEC; }
    private get onBeat(): boolean {
        const p = this.phase;
        return Math.min(p, 1 - p) <= BEAT_WINDOW;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.pullDown) {
            this.stretch = clamp(this.stretch + this.pullRate * dt, 0, 2);
            if (this.stretch > NOODLE_SNAP) { this.finish('snapped', 'fail'); return; }
        }
        if (this.t >= DURATION) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'pull') { this.pullDown = down; return; }
        if (id !== 'fold' || !down) return;
        if (this.stretch < NOODLE_READY) return;
        this.folds += 1;
        if (!this.onBeat) this.mistakes += 1;
        this.stretch = 0.2;
        if (this.folds >= NOODLE_FOLDS) {
            this.finish('clear', this.mistakes === 0 ? 'success' : this.mistakes <= 2 ? 'draw' : 'fail');
        }
    }

    private finish(endedBy: string, outcome: PlayResult['outcome']): void {
        this.done = { outcome, bonusRatio: endedBy === 'clear' ? clamp(1 - this.mistakes * 0.25, 0, 1) : 0, endedBy };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'noodle', value: this.stretch, tint: this.stretch >= NOODLE_READY ? 'good' : 'none' },
            { id: 'beat', value: this.phase, tint: this.onBeat ? 'good' : 'ok' },
            { id: 'flour', visible: this.pullDown, value: this.stretch },
        ];
        return {
            parts,
            statusKey: 'life.play.noodles.status', statusArgs: [String(this.folds), String(NOODLE_FOLDS), String(this.mistakes)],
            twistKey: this.soft ? 'life.play.noodles.twist.soft' : 'life.play.noodles.twist.firm', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const NOODLES_ENTRY: SkillPlayEntry = { def: NOODLES_DEF, create: (rng) => new NoodlesInstance(rng) };
