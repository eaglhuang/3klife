// @spec-source → 生活技能專屬玩法企劃表 massage（推拿的／推拿穴點）；PROG-2-12013
/**
 * MassagePlay — 推拿的「沿背推按」
 * 按住「推行」沿背部路徑前進；走到痠痛點時按住「按壓」舒緩，按滿才算鬆開。
 * 按壓超過一定時間就會喊痛（力道太大），喊痛三次失敗。走完全程或三處都舒緩即結束。
 * 專屬變化：每局隨機痠痛點位置（每處間距不同）。
 */
import tuning from '../../../../../resources/data/skill-play-massage.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';

export const MASS_SPOTS = 3;
export const MASS_OUCH_MAX: number = tuning.ouchMax;
const STROKE_SPEED: number = tuning.strokeSpeed;
const RELIEF_RATE: number = tuning.reliefRate;
const PRESS_MAX: number = tuning.pressMaxSec;
/** 快要喊痛時手掌先變紅，讓玩家看得出該放手 */
const PRESS_WARN: number = tuning.pressWarnSec;
const REACH: number = tuning.reach;
/** 手掌中心走過的寬度（痠痛點用同一把尺，看起來對準就是真的對準） */
const TRAVEL = 0.84;
const PALM_CENTER = 0.09;
const SPOT_W = REACH * 2 * TRAVEL;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'massage_back', sprite: 'life/skill-art/popups/massage', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'palm', slot: 'tool', shape: 'palm', source: 'vector', fx: 0.02, fy: 0.56, fw: 0.14, fh: 0.3, missingArt: '雙手' },
    { id: 'steam', slot: 'feedback', shape: 'steam', source: 'vector', fx: 0.05, fy: 0.3, fw: 0.9, fh: 0.2, missingArt: '氣流' },
    ...[0, 1, 2].map((i): ArtPart => ({ id: `s${i}`, slot: 'target', shape: 'sore_spot', source: 'vector', fx: PALM_CENTER - SPOT_W / 2, fy: 0.42, fw: SPOT_W, fh: 0.14, missingArt: '痠痛點' })),
];
const controls: PlayControl[] = [
    { id: 'stroke', labelKey: 'life.play.massage.stroke', kind: 'hold', shape: 'hand', fx: 0.02, fy: 0.02, fw: 0.45, fh: 0.2, tint: 'cold' },
    { id: 'press', labelKey: 'life.play.massage.press', kind: 'hold', shape: 'hand', fx: 0.53, fy: 0.02, fw: 0.45, fh: 0.2, tint: 'hot' },
];

export const MASSAGE_DEF: SkillPlayDef = {
    skillId: 'massage', nameKey: 'life.play.massage.name', hintKey: 'life.play.massage.hint2',
    coreOp: '按住推行沿背前進，遇到痠痛點按住按壓舒緩',
    twist: '每局隨機痠痛點位置；按壓太久會喊痛',
    expGame: 'medicine', durationSec: 40, art, controls,
};

class MassageInstance implements SkillPlayInstance {
    private t = 0;
    private pos = 0;
    private readonly spots: number[];
    private readonly relief = [0, 0, 0];
    private readonly relieved = new Set<number>();
    private pressing = false;
    private stroking = false;
    private pressHeld = 0;
    private ouch = 0;
    private steam = 0;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const base = [0.2, 0.5, 0.8];
        this.spots = base.map((b) => b + (rng() - 0.5) * 0.08);
    }

    private spotAt(): number {
        for (let i = 0; i < this.spots.length; i++) {
            if (!this.relieved.has(i) && Math.abs(this.pos - this.spots[i]) <= REACH) return i;
        }
        return -1;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.steam = Math.max(0, this.steam - dt);
        const zone = this.spotAt();
        if (this.pressing && zone >= 0) {
            this.pressHeld += dt;
            this.relief[zone] = Math.min(1, this.relief[zone] + RELIEF_RATE * dt);
            this.steam = 0.3;
            if (this.pressHeld > PRESS_MAX) { this.ouch += 1; this.pressHeld = 0; this.pressing = false; }
            if (this.relief[zone] >= 1) { this.relieved.add(zone); this.pressing = false; this.pressHeld = 0; }
            if (this.ouch >= MASS_OUCH_MAX) { this.finish('ouch'); return; }
            if (this.relieved.size >= MASS_SPOTS) { this.finish('clear'); return; }
        } else if (this.stroking && !this.pressing) {
            this.pos = Math.min(1, this.pos + STROKE_SPEED * dt);
            if (this.pos >= 1) { this.finish('end'); return; }
        }
        if (this.t >= MASSAGE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'stroke') this.stroking = down;
        if (id === 'press') {
            this.pressing = down;
            if (!down) this.pressHeld = 0;
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        const n = this.relieved.size;
        if (why === 'clear') outcome = this.ouch <= 1 ? 'success' : 'draw';
        else if (n >= 2) outcome = 'draw';
        this.done = { outcome, bonusRatio: n / MASS_SPOTS, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'palm', dx: this.pos * TRAVEL, tint: this.pressHeld >= PRESS_WARN ? 'hot' : 'none' },
            { id: 'steam', visible: this.steam > 0, value: this.steam / 0.3 },
            ...this.spots.map((_, i): PartState => ({ id: `s${i}`, dx: this.spots[i] * TRAVEL, value: this.relief[i] })),
        ];
        return {
            parts,
            statusKey: 'life.play.massage.status', statusArgs: [String(this.relieved.size), String(MASS_SPOTS), String(this.ouch), String(MASS_OUCH_MAX)],
            twistKey: 'life.play.massage.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const MASSAGE_ENTRY: SkillPlayEntry = { def: MASSAGE_DEF, create: (rng) => new MassageInstance(rng) };
