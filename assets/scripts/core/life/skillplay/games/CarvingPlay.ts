// @spec-source → 生活技能專屬玩法企劃表 carving（雕刻）；PROG-2-12013
/**
 * CarvingPlay — 雕刻「刀走輪廓」
 * 按住「刻」讓刻刀沿淡色輪廓慢慢走；木紋會把刀往一邊帶，按住「左移」「右移」把刀拉回輪廓中線。
 * 刀偏離中線太遠就不算數。刻滿輪廓後依「有效刻線比例」判定。
 * 專屬變化：每局隨機圖樣（鳥、花、魚）與木料硬度；硬紋木料木紋拉得更猛。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const CARVE_TIME = 10;
export const CARVE_GOOD_BAND = 0.18;
export const CARVE_STEER_RATE = 0.7;

export const CARVE_GRAINS = [
    { id: 'soft', pull: 0.22 },
    { id: 'hard', pull: 0.36 },
] as const;

/** 木紋帶動刀偏移（rng 呼叫順序固定，測試可重建） */
export function grainSetup(rng: () => number): { grainId: string; pull: number; p1: number; p2: number } {
    const g = CARVE_GRAINS[Math.floor(rng() * CARVE_GRAINS.length) % CARVE_GRAINS.length];
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    return { grainId: g.id, pull: g.pull, p1, p2 };
}

export function grainDrift(s: { pull: number; p1: number; p2: number }, t: number): number {
    return s.pull * Math.sin(1.3 * t + s.p1) + 0.12 * Math.sin(2.9 * t + s.p2);
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/carving', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'block', slot: 'target', shape: 'carving_block', source: 'vector', partSprite: 'life/skill-art/parts/part_carving_block', fx: 0.1, fy: 0.2, fw: 0.8, fh: 0.5, missingArt: '木塊（方形木料，木紋清楚）' },
    { id: 'outline', slot: 'target', shape: 'outline', source: 'vector', fx: 0.2, fy: 0.27, fw: 0.6, fh: 0.36, missingArt: '淡色輪廓圖樣（鳥、花、魚三款線稿）' },
    { id: 'blade', slot: 'tool', shape: 'chisel', source: 'vector', partSprite: 'life/skill-art/parts/part_chisel', fx: 0.44, fy: 0.5, fw: 0.12, fh: 0.2, missingArt: '刻刀（小平口刀，Q 版）' },
    { id: 'chips', slot: 'feedback', shape: 'wood_chip', source: 'vector', fx: 0.5, fy: 0.22, fw: 0.2, fh: 0.12, missingArt: '木屑飛濺（三幀）' },
];

const controls: PlayControl[] = [
    { id: 'carve', labelKey: 'life.play.carving2.carve', kind: 'hold', shape: 'button', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.2, tint: 'good' },
    { id: 'left', labelKey: 'life.play.carving2.left', kind: 'hold', shape: 'button', fx: 0.04, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
    { id: 'right', labelKey: 'life.play.carving2.right', kind: 'hold', shape: 'button', fx: 0.7, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
];

export const CARVE_DEF: SkillPlayDef = {
    skillId: 'carving', nameKey: 'life.play.carving2.name', hintKey: 'life.play.carving2.hint',
    coreOp: '按住拖動刻刀沿淡色輪廓描，偏出輪廓扣完整度',
    twist: '每局隨機圖樣（鳥、花、魚）與木料硬度；硬紋木料木紋會把刀帶偏',
    expGame: 'calligraphy', durationSec: 30, art, controls,
};

class CarvingInstance implements SkillPlayInstance {
    private t = 0;
    private carved = 0;
    private good = 0;
    private steer = 0;
    private carving = false;
    private steerDir = 0;
    private done: PlayResult | null = null;
    private readonly grain: { pull: number; p1: number; p2: number };
    private readonly grainId: string;
    private err = 0;

    constructor(rng: () => number) {
        const g = grainSetup(rng);
        this.grain = { pull: g.pull, p1: g.p1, p2: g.p2 };
        this.grainId = g.grainId;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.steer = clamp(this.steer + this.steerDir * CARVE_STEER_RATE * dt, -1, 1);
        this.err = grainDrift(this.grain, this.t) + this.steer;
        if (this.carving) {
            if (Math.abs(this.err) < CARVE_GOOD_BAND) this.good += dt;
            this.carved += dt;
            if (this.carved >= CARVE_TIME) { this.finish('done'); return; }
        }
        if (this.t >= CARVE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'carve') this.carving = down;
        else if (id === 'left') this.steerDir = down ? -1 : (this.steerDir === -1 ? 0 : this.steerDir);
        else if (id === 'right') this.steerDir = down ? 1 : (this.steerDir === 1 ? 0 : this.steerDir);
    }

    private finish(why: string): void {
        const ratio = clamp(this.good / CARVE_TIME, 0, 1);
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = ratio >= 0.8 ? 'success' : ratio >= 0.6 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: ratio, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'outline', value: clamp(this.carved / CARVE_TIME, 0, 1) },
            { id: 'blade', dx: clamp(this.err, -1, 1) * 0.35, tint: Math.abs(this.err) < CARVE_GOOD_BAND ? 'good' : 'bad' },
            { id: 'chips', visible: this.carving && !this.done, value: 1 },
        ];
        return {
            parts,
            statusKey: 'life.play.carving2.status', statusArgs: [String(Math.round(clamp(this.good / CARVE_TIME, 0, 1) * 100))],
            progress: clamp(this.good / CARVE_TIME, 0, 1),
            twistKey: `life.play.carving2.twist.${this.grainId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const CARVE_ENTRY: SkillPlayEntry = { def: CARVE_DEF, create: (rng) => new CarvingInstance(rng) };
