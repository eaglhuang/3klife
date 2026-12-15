// @spec-source → 生活技能專屬玩法企劃表 puppetry（演偶戲的）；PROG-2-12013
/**
 * PuppetryPlay — 操偶「提線演戲」
 * 左右手各握一條線，按住「左線」「右線」把偶人的左右臂拉到畫面上的動作提示位置（弓身、揮手、跳起、轉身），維持約 0.8 秒算做完一段。
 * 專屬變化：劇情橋段隨機；線會纏住，纏住時兩條線都拉不動，要按「解線」三次才解開。做完四段動作過關。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const PUPPET_ACTIONS = 4;
export const PUPPET_HOLD_SEC = 0.8;
export const PUPPET_TOL = 0.12;
export const PUPPET_TANGLE_CHANCE = 0.3;
export const PUPPET_UNTANGLE_TAPS = 3;
const RISE = 0.7;
const FALL = 0.5;
const GAP_SEC = 0.4;

/** 動作：左臂、右臂目標高度（0～1） */
export const PUPPET_POSES: readonly { key: string; l: number; r: number }[] = [
    { key: 'bow', l: 0.3, r: 0.3 },
    { key: 'wave', l: 0.0, r: 0.8 },
    { key: 'jump', l: 1.0, r: 1.0 },
    { key: 'spin', l: 0.6, r: 0.2 },
];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/puppetry', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'puppet', slot: 'target', shape: 'puppet', source: 'vector', fx: 0.36, fy: 0.22, fw: 0.28, fh: 0.56, missingArt: '偶人（布偶，四肢可動）' },
    { id: 'cue', slot: 'target', shape: 'puppet_cue', source: 'vector', fx: 0.7, fy: 0.22, fw: 0.28, fh: 0.56, labelKey: 'life.play.puppetry.cue', missingArt: '動作提示（小圖示：弓身、揮手、跳起、轉身）' },
    { id: 'strings', slot: 'tool', shape: 'string_line', source: 'vector', fx: 0.04, fy: 0.22, fw: 0.92, fh: 0.7, missingArt: '提線（從手掌連到偶人的細線）' },
    { id: 'clap', slot: 'feedback', shape: 'clap_burst', source: 'vector', fx: 0.3, fy: 0.5, fw: 0.4, fh: 0.4, missingArt: '掌聲（拍手小星，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'left', labelKey: 'life.play.puppetry.left', kind: 'hold', shape: 'string_line', fx: 0.04, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'right', labelKey: 'life.play.puppetry.right', kind: 'hold', shape: 'string_line', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' },
    { id: 'untangle', labelKey: 'life.play.puppetry.untangle', kind: 'tap', shape: 'string_line', fx: 0.68, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'bad' },
];

export const PUPPET_DEF: SkillPlayDef = {
    skillId: 'puppetry', nameKey: 'life.play.puppetry.name', hintKey: 'life.play.puppetry.hint',
    coreOp: '左右手各拉一條線，把偶人擺到動作提示的姿勢',
    twist: '劇情橋段隨機；線會纏住，要按解線三次才解開；做完四段過關',
    expGame: 'timing', durationSec: 40, art, controls,
};

class PuppetryInstance implements SkillPlayInstance {
    private t = 0;
    private readonly order: number[] = [];
    private step = 0;
    private l = 0;
    private r = 0;
    private holdT = 0;
    private gap = 0;
    private tangled = false;
    private taps = 0;
    private completed = 0;
    private flash = 0;
    private leftHeld = false;
    private rightHeld = false;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        const pool = [0, 1, 2, 3];
        while (pool.length) this.order.push(pool.splice(Math.floor(this.rng() * pool.length) % pool.length, 1)[0]);
        this.rollTangle();
    }

    private pose() { return PUPPET_POSES[this.order[this.step % PUPPET_ACTIONS]]; }

    private rollTangle(): void { this.tangled = this.rng() < PUPPET_TANGLE_CHANCE; this.taps = 0; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.gap > 0) { this.gap -= dt; if (this.gap <= 0) this.rollTangle(); }
        else if (!this.tangled) {
            this.l = clamp(this.l + (this.leftHeld ? RISE : -FALL) * dt, 0, 1);
            this.r = clamp(this.r + (this.rightHeld ? RISE : -FALL) * dt, 0, 1);
            const p = this.pose();
            const on = Math.abs(this.l - p.l) <= PUPPET_TOL && Math.abs(this.r - p.r) <= PUPPET_TOL;
            this.holdT = on ? this.holdT + dt : 0;
            if (this.holdT >= PUPPET_HOLD_SEC) this.complete();
        } else {
            this.l = clamp(this.l - FALL * dt, 0, 1);
            this.r = clamp(this.r - FALL * dt, 0, 1);
        }
        if (!this.done && this.t >= 40) this.finish('timeout');
    }

    private complete(): void {
        this.completed += 1;
        this.flash = 0.5;
        this.holdT = 0;
        this.step += 1;
        this.l = 0; this.r = 0;
        if (this.completed >= PUPPET_ACTIONS) { this.finish('clear'); return; }
        this.gap = GAP_SEC;
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'left') { this.leftHeld = down; return; }
        if (id === 'right') { this.rightHeld = down; return; }
        if (id !== 'untangle' || !down || !this.tangled) return;
        this.taps += 1;
        if (this.taps >= PUPPET_UNTANGLE_TAPS) this.tangled = false;
    }

    private finish(why: string): void {
        const outcome = this.completed >= PUPPET_ACTIONS ? 'success' : this.completed >= 2 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.completed / PUPPET_ACTIONS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const p = this.gap > 0 || this.done ? null : this.pose();
        const parts: PartState[] = [
            { id: 'puppet', value: this.l, value2: this.r, tint: this.tangled ? 'bad' : 'none' },
            { id: 'cue', visible: p !== null, value: p ? p.l : 0, value2: p ? p.r : 0 },
            { id: 'strings', value: this.l, value2: this.r, tint: this.tangled ? 'bad' : 'ok' },
            { id: 'clap', visible: this.flash > 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.puppetry.status', statusArgs: [String(Math.min(this.completed + 1, PUPPET_ACTIONS)), String(PUPPET_ACTIONS), String(this.completed)],
            twistKey: this.tangled ? 'life.play.puppetry.twist.tangled' : 'life.play.puppetry.twist.normal', twistArgs: [String(this.taps), String(PUPPET_UNTANGLE_TAPS)],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const PUPPET_ENTRY: SkillPlayEntry = { def: PUPPET_DEF, create: (rng) => new PuppetryInstance(rng) };
