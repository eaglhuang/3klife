// @spec-source → 生活技能專屬玩法企劃表 wrestling（角力的）；PROG-2-12013
/**
 * WrestlingPlay — 角力「推拒」
 * 左右快點交替累積推力；對手會不定時突然發力（畫面出現「穩住」提示），要在提示時按「穩住」化解，否則被推退一大步。
 * 專屬變化：對手力氣每場隨機、爆發時機隨機；把對手推出圈外（位置到頂）即勝，被推出圈外即敗。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const WRESTLE_SEC = 30;
export const WRESTLE_BURST_WINDOW = 1.0;
export const WRESTLE_BURST_PENALTY = 0.5;
const PUSH_ALT = 0.3;
const PUSH_SAME = 0.05;
const FORCE_DECAY = 0.5;
const FLOW = 0.5;

/**
 * 兩位角力者的水平位移（玩法區寬的比例）：推佔上風時兩人一起往對手側移，被推則往回退；
 * 出力時自己往前頂，對手爆發時往前撲、自己後仰。
 */
export function wrestlePose(pos: number, force: number, bursting: boolean): { self: number; opponent: number } {
    const base = clamp(pos, -1, 1) * 0.18;
    return {
        self: base + clamp(force, 0, 1) * 0.04 - (bursting ? 0.03 : 0),
        opponent: base - (bursting ? 0.05 : 0),
    };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/wrestling', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'ring', slot: 'target', shape: 'wrestle_ring', source: 'vector', fx: 0.04, fy: 0.2, fw: 0.92, fh: 0.5, missingArt: '圈（草蓆相撲圈，邊緣有土線）' },
    { id: 'opponent', slot: 'target', shape: 'wrestler', source: 'vector', fx: 0.52, fy: 0.24, fw: 0.26, fh: 0.52, partSprite: 'life/skill-art/play/wrestler_zhang_fei', missingArt: '對手角力士（Q 版，赤膊、四股站姿）' },
    { id: 'self', slot: 'tool', shape: 'wrestler', source: 'vector', fx: 0.22, fy: 0.24, fw: 0.26, fh: 0.52, partSprite: 'life/skill-art/play/wrestler_dian_wei', missingArt: '玩家角力士（同上，另一色）' },
    { id: 'burst', slot: 'target', shape: 'action_cue', source: 'vector', fx: 0.4, fy: 0.78, fw: 0.2, fh: 0.14, missingArt: '穩住提示（紅色爆發記號）' },
    { id: 'dust', slot: 'feedback', shape: 'dust_puff', source: 'vector', fx: 0.4, fy: 0.18, fw: 0.2, fh: 0.2, missingArt: '塵土（三幀）' },
];
const controls: PlayControl[] = [
    { id: 'push_left', labelKey: 'life.play.wrestling.push_left', kind: 'tap', shape: 'wrestler', fx: 0.04, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'push_right', labelKey: 'life.play.wrestling.push_right', kind: 'tap', shape: 'wrestler', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'steady', labelKey: 'life.play.wrestling.steady', kind: 'tap', shape: 'action_cue', fx: 0.68, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'bad' },
];

export const WRESTLE_DEF: SkillPlayDef = {
    skillId: 'wrestling', nameKey: 'life.play.wrestling.name', hintKey: 'life.play.wrestling.hint',
    coreOp: '左右交替快點累積推力，對手爆發時按穩住',
    twist: '對手力氣每場隨機、爆發時機隨機；把對手推出圈外即勝',
    expGame: 'timing', durationSec: WRESTLE_SEC, art, controls,
};

class WrestlingInstance implements SkillPlayInstance {
    private t = 0;
    private pos = 0.5;          // +1＝把對手推出圈外（勝）；-1＝自己被推出圈外（敗）
    private force = 0;         // 玩家推力 0～1
    private lastSide = '';
    private opp = 0.3;         // 對手基礎力氣
    private burstLeft = 0;     // >0 表示爆發提示中
    private nextBurst = 0;
    private bursts = 0;
    private shake = 0;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.opp = 0.25 + this.rng() * 0.3;
        this.nextBurst = 6 + this.rng() * 4;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.shake = Math.max(0, this.shake - dt);
        this.force = Math.max(0, this.force - FORCE_DECAY * dt);
        if (this.burstLeft > 0) {
            this.burstLeft -= dt;
            if (this.burstLeft <= 0) { this.burstLeft = 0; this.pos -= WRESTLE_BURST_PENALTY; this.shake = 0.6; }
        } else if (this.bursts < 3 && this.t >= this.nextBurst) {
            this.bursts += 1;
            this.burstLeft = WRESTLE_BURST_WINDOW;
            this.nextBurst = this.t + 5 + this.rng() * 4;
        }
        const oppForce = this.opp + (this.burstLeft > 0 ? 1.2 : 0);
        this.pos = clamp(this.pos + (this.force - oppForce) * FLOW * dt, -1, 1);
        if (this.pos >= 1) this.finish('clear');
        else if (this.pos <= -1) this.finish('escape');
        else if (this.t >= WRESTLE_SEC) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (id === 'steady') {
            if (this.burstLeft > 0) { this.burstLeft = 0; this.shake = 0; }
            return;
        }
        if (id !== 'push_left' && id !== 'push_right') return;
        const side = id === 'push_left' ? 'L' : 'R';
        this.force = Math.min(1, this.force + (side !== this.lastSide ? PUSH_ALT : PUSH_SAME));
        this.lastSide = side;
    }

    private finish(why: string): void {
        const outcome = why === 'clear' ? 'success' : why === 'timeout' && this.pos > -0.2 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp((this.pos + 1) / 2, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const pose = wrestlePose(this.pos, this.force, this.burstLeft > 0);
        const parts: PartState[] = [
            { id: 'opponent', dx: pose.opponent, tint: this.burstLeft > 0 ? 'hot' : 'none' },
            { id: 'self', dx: pose.self, value: this.force, tint: 'good' },
            { id: 'burst', visible: this.burstLeft > 0, value: this.burstLeft / WRESTLE_BURST_WINDOW, tint: 'bad' },
            { id: 'dust', visible: this.shake > 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.wrestling.status', statusArgs: [String(Math.round(this.pos * 100))],
            twistKey: this.burstLeft > 0 ? 'life.play.wrestling.twist.burst' : 'life.play.wrestling.twist.calm', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const WRESTLE_ENTRY: SkillPlayEntry = { def: WRESTLE_DEF, create: (rng) => new WrestlingInstance(rng) };
