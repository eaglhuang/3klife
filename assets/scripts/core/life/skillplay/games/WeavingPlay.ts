// @spec-source → 生活技能專屬玩法企劃表 weaving（織布）；PROG-2-12013
/**
 * WeavingPlay — 織布「穿梭織布」
 * 梭子在經線間來回滑動，對準亮起的緯線格時按「投梭」，織滿 8 列。沒對準就斷線，斷 3 次整匹廢掉。
 * 專屬變化：每局隨機花紋（條紋梭子快、格紋中、花紋慢），每列落點也隨機。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const WEAVE_ROWS = 8;
export const WEAVE_COLS = 5;
export const WEAVE_BREAK_LIMIT = 3;
export const WEAVE_PATTERNS = [
    { id: 'stripe', speed: 1.1 },
    { id: 'check', speed: 0.85 },
    { id: 'flower', speed: 0.6 },
] as const;

/** 梭子位置 0～1（三角波來回） */
function shuttleX(phase: number): number {
    const m = ((phase % 2) + 2) % 2;
    return 1 - Math.abs(m - 1);
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/weaving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'loom', slot: 'target', shape: 'loom', source: 'vector', fx: 0.06, fy: 0.2, fw: 0.88, fh: 0.4, missingArt: '經緯線布架（直立木架，經線成排）' },
    { id: 'pattern', slot: 'target', shape: 'pattern_card', source: 'vector', fx: 0.66, fy: 0.64, fw: 0.28, fh: 0.16, missingArt: '花紋樣板（五格樣板卡）' },
    { id: 'shuttle', slot: 'tool', shape: 'shuttle', source: 'vector', fx: 0.1, fy: 0.42, fw: 0.14, fh: 0.12, missingArt: '梭子（木梭，線軸可見）' },
    { id: 'cloth', slot: 'feedback', shape: 'cloth_strip', source: 'vector', fx: 0.1, fy: 0.1, fw: 0.8, fh: 0.08, missingArt: '織好的布條（花紋逐列出現）' },
];

const controls: PlayControl[] = [
    { id: 'throw', labelKey: 'life.play.weaving.throw', kind: 'tap', shape: 'shuttle', fx: 0.3, fy: 0.02, fw: 0.4, fh: 0.2, tint: 'oolong' },
];

export const WEAVE_DEF: SkillPlayDef = {
    skillId: 'weaving', nameKey: 'life.play.weaving.name', hintKey: 'life.play.weaving.hint',
    coreOp: '左右來回的梭子對準亮起的緯線格時投梭',
    twist: '每局隨機花紋（條紋快、格紋中、花紋慢）；每列落點隨機；沒對準就斷線',
    expGame: 'timing', durationSec: 30, art, controls,
};

class WeavingInstance implements SkillPlayInstance {
    private t = 0;
    private phase = 0;
    private row = 0;
    private breaks = 0;
    private done: PlayResult | null = null;
    private readonly speed: number;
    private readonly patternId: string;
    private readonly targets: number[] = [];

    constructor(rng: () => number) {
        const p = WEAVE_PATTERNS[Math.floor(rng() * WEAVE_PATTERNS.length) % WEAVE_PATTERNS.length];
        this.patternId = p.id;
        this.speed = p.speed;
        for (let r = 0; r < WEAVE_ROWS; r++) this.targets.push(Math.floor(rng() * WEAVE_COLS));
    }

    private shuttleCol(): number {
        return Math.min(WEAVE_COLS - 1, Math.floor(shuttleX(this.phase) * WEAVE_COLS));
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.phase += dt * this.speed * 1.5;
        if (this.t >= WEAVE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'throw') return;
        if (this.shuttleCol() === this.targets[this.row]) {
            this.row += 1;
            if (this.row >= WEAVE_ROWS) this.finish('done');
        } else {
            this.breaks += 1;
            if (this.breaks >= WEAVE_BREAK_LIMIT) this.finish('break');
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.breaks === 0 ? 'success' : this.breaks === 1 ? 'draw' : 'fail';
        else if (why === 'timeout' && this.row >= WEAVE_ROWS - 2 && this.breaks <= 1) outcome = 'draw';
        this.done = { outcome, bonusRatio: clamp(this.row / WEAVE_ROWS - this.breaks * 0.15, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const x = shuttleX(this.phase);
        const target = this.targets[Math.min(this.row, WEAVE_ROWS - 1)];
        const parts: PartState[] = [
            { id: 'shuttle', dx: x * 0.76, tint: 'oolong' },
            { id: 'pattern', value: target / (WEAVE_COLS - 1) },
            { id: 'cloth', value: this.row / WEAVE_ROWS, visible: this.row > 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.weaving.status', statusArgs: [String(this.row), String(WEAVE_ROWS), String(this.breaks)],
            twistKey: `life.play.weaving.twist.${this.patternId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const WEAVE_ENTRY: SkillPlayEntry = { def: WEAVE_DEF, create: (rng) => new WeavingInstance(rng) };
