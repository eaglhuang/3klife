// @spec-source → 生活技能專屬玩法企劃表 pottery（燒陶）；PROG-2-12013
/**
 * PotteryPlay — 燒陶「拉坯成形」
 * 按住「拉坯」把泥團往上拉高；轉盤會忽快忽慢，泥坯也會慢慢歪。用「左扶」「右扶」點一下把坯身扶正。
 * 歪太久坯會垮掉，拉到目標高度且歪得少才算成功。
 * 專屬變化：每局隨機花瓶樣式（細頸高瓶、圓肚矮罐），目標高度不同。
 */
import tuning from '../../../../../resources/data/skill-play-pottery.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const POT_PULL_PER_SEC: number = tuning.pullPerSec;
export const POT_NUDGE: number = tuning.nudge;
export const POT_WOBBLE_LIMIT: number = tuning.wobbleLimit;
export const POT_COLLAPSE_SEC: number = tuning.collapseSec;
export const POT_OK_SEC: number = tuning.okSec;
export const POT_DRAW_SEC: number = tuning.drawSec;

export const POT_STYLES = [
    { id: 'tall', target: 0.9 },
    { id: 'round', target: 0.6 },
] as const;

/** 依 rng 決定樣式、漂移相位與漂移強度（呼叫順序固定） */
export function potterySetup(rng: () => number): { styleId: string; target: number; phase: number; drift: number } {
    const s = POT_STYLES[Math.floor(rng() * POT_STYLES.length) % POT_STYLES.length];
    const phase = rng() * Math.PI * 2;
    const drift = tuning.driftBase + rng() * tuning.driftVary;
    return { styleId: s.id, target: s.target, phase, drift };
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/pottery', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'wheel', slot: 'target', shape: 'pottery_wheel', source: 'vector', fx: 0.1, fy: 0.1, fw: 0.8, fh: 0.3, missingArt: '轉盤（陶轉盤，俯視傾斜）' },
    { id: 'ghost', slot: 'target', shape: 'clay_vase', source: 'vector', fx: 0.72, fy: 0.42, fw: 0.2, fh: 0.4, missingArt: '樣式圖（花瓶剪影）' },
    { id: 'clay', slot: 'tool', shape: 'clay_vase', source: 'vector', fx: 0.36, fy: 0.42, fw: 0.28, fh: 0.4, missingArt: '泥坯（濕泥，表面有光澤）' },
    { id: 'splash', slot: 'feedback', shape: 'mud_splash', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.2, missingArt: '泥點飛濺（三幀）' },
];

const controls: PlayControl[] = [
    { id: 'pull', labelKey: 'life.play.pottery.pull', kind: 'hold', shape: 'button', fx: 0.04, fy: 0.02, fw: 0.3, fh: 0.2, tint: 'good' },
    { id: 'left', labelKey: 'life.play.pottery.left', kind: 'tap', shape: 'button', fx: 0.4, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
    { id: 'right', labelKey: 'life.play.pottery.right', kind: 'tap', shape: 'button', fx: 0.7, fy: 0.02, fw: 0.26, fh: 0.2, tint: 'ok' },
];

export const POT_DEF: SkillPlayDef = {
    skillId: 'pottery', nameKey: 'life.play.pottery.name', hintKey: 'life.play.pottery.hint2',
    coreOp: '按住拉高泥團，左右點調整保持坯身對稱',
    twist: '每局隨機花瓶樣式（細頸高瓶、圓肚矮罐）；轉速忽快忽慢，坯身會慢慢歪',
    expGame: 'tea', durationSec: 30, art, controls,
};

class PotteryInstance implements SkillPlayInstance {
    private t = 0;
    private height = 0;
    private lean = 0;
    private wobble = 0;
    private pulling = false;
    private done: PlayResult | null = null;
    private readonly styleId: string;
    private readonly target: number;
    private readonly phase: number;
    private readonly drift: number;

    constructor(rng: () => number) {
        const s = potterySetup(rng);
        this.styleId = s.styleId;
        this.target = s.target;
        this.phase = s.phase;
        this.drift = s.drift;
    }

    /** 轉速倍率，0.5～1.5 */
    private speed(): number { return 1 + 0.5 * Math.sin(1.7 * this.t + this.phase); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        const sp = this.speed();
        // 泥坯越高越不穩；拉坯時歪得更快；一直往同一邊歪（不是來回晃），不扶就越歪越遠
        const grow = 1 + tuning.driftGrow * this.height + (this.pulling ? tuning.pullTilt : 0);
        this.lean = clamp(this.lean + this.drift * (Math.sin(0.9 * this.t + this.phase) + tuning.bias) * sp * grow * dt, -1, 1);
        const wobbly = Math.abs(this.lean) > POT_WOBBLE_LIMIT;
        if (wobbly) this.wobble += dt;
        // 坯身歪過頭時泥會打滑，拉不起來；要先扶正
        if (this.pulling && !wobbly) this.height = clamp(this.height + POT_PULL_PER_SEC * sp * dt, 0, 1.2);
        if (this.wobble >= POT_COLLAPSE_SEC) { this.finish('collapse'); return; }
        if (this.height >= this.target) { this.finish('done'); return; }
        if (this.t >= POT_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'pull') { this.pulling = down; return; }
        if (!down) return;
        if (id === 'left') this.lean = clamp(this.lean - POT_NUDGE, -1, 1);
        else if (id === 'right') this.lean = clamp(this.lean + POT_NUDGE, -1, 1);
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'done') outcome = this.wobble < POT_OK_SEC ? 'success' : this.wobble < POT_DRAW_SEC ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.height / this.target - this.wobble / POT_COLLAPSE_SEC, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'wheel', value: this.speed() / 1.5 },
            { id: 'clay', value: clamp(this.height, 0, 1), dx: this.lean * 0.12 },
            { id: 'ghost', value: this.target, tint: 'white' },
            { id: 'splash', visible: Math.abs(this.lean) > POT_WOBBLE_LIMIT },
        ];
        return {
            parts,
            statusKey: 'life.play.pottery.status', statusArgs: [String(Math.round(clamp(this.height / this.target, 0, 1) * 100)), String(this.wobble.toFixed(1))],
            progress: clamp(this.height / this.target, 0, 1),
            twistKey: `life.play.pottery.twist.${this.styleId}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const POT_ENTRY: SkillPlayEntry = { def: POT_DEF, create: (rng) => new PotteryInstance(rng) };
