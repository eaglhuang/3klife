// @spec-source → 生活技能專屬玩法企劃表 dagger（擲刀的）；PROG-2-12013
/**
 * DaggerPlay — 擲刀「中靶」
 * 按住「左移／右移」調整出刀角度，按住「蓄力」讓力道慢慢上來，放開就擲出；靶會左右來回移動。
 * 專屬變化：每場靶的擺幅與速度隨機；力道太大或太小都會偏離，要抓準角度與力道的配合。靶心判定窄；3 刀全中成功、中 2 刀平手，只中 1 刀算失敗。
 */
import tuning from '../../../../../resources/data/skill-play-dagger.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const DAGGER_THROWS = 3;
export const DAGGER_SUCCESS_HITS: number = tuning.successHits;
export const DAGGER_DRAW_HITS: number = tuning.drawHits;
/** 力道 0.6 為標準力，偏離一分會讓落點偏一點 */
export const DAGGER_STD_POWER = 0.6;
export const DAGGER_POWER_SPREAD = 1.2;
const HIT_RADIUS: number = tuning.hitRadius;
const AIM_RATE = 0.9;
const CHARGE_RATE = 0.9;
const FLIGHT_SEC = 0.5;

/** 落點：角度加上力道偏差 */
export function daggerLanding(aim: number, power: number): number {
    return clamp(aim + (power - DAGGER_STD_POWER) * DAGGER_POWER_SPREAD, -1.3, 1.3);
}
/** 是否中靶（靶心與落點距離在半徑內） */
export function daggerHits(landing: number, boardX: number): boolean {
    return Math.abs(landing - boardX) < HIT_RADIUS;
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/dagger', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'board', slot: 'target', shape: 'moving_board', source: 'vector', fx: 0.2, fy: 0.45, fw: 0.6, fh: 0.36, missingArt: '移動靶（木板靶，左右來回移動的靶架）' },
    { id: 'blade', slot: 'tool', shape: 'dagger', source: 'vector', fx: 0.42, fy: 0.16, fw: 0.16, fh: 0.2, missingArt: '飛刀（刀身與護手）' },
    { id: 'trail', slot: 'feedback', shape: 'blade_trail', source: 'vector', fx: 0.3, fy: 0.3, fw: 0.4, fh: 0.4, missingArt: '刀光（弧形殘影，三幀）' },
];
const controls: PlayControl[] = [
    { id: 'aim_left', labelKey: 'life.play.dagger.aim_left', kind: 'hold', shape: 'dagger', fx: 0.02, fy: 0.02, fw: 0.22, fh: 0.16, tint: 'ok' },
    { id: 'aim_right', labelKey: 'life.play.dagger.aim_right', kind: 'hold', shape: 'dagger', fx: 0.26, fy: 0.02, fw: 0.22, fh: 0.16, tint: 'ok' },
    { id: 'charge', labelKey: 'life.play.dagger.charge', kind: 'hold', shape: 'dagger', fx: 0.56, fy: 0.02, fw: 0.42, fh: 0.16, tint: 'gold' },
];

export const DAGGER_DEF: SkillPlayDef = {
    skillId: 'dagger', nameKey: 'life.play.dagger.name', hintKey: 'life.play.dagger.hint2',
    coreOp: '按住調角度與蓄力，放開擲出飛刀',
    twist: '每場靶的擺幅與速度隨機；力道偏離標準會讓刀落偏；靶心判定窄，三刀中至少兩刀才過關',
    expGame: 'timing', durationSec: 30, art, controls,
};

class DaggerInstance implements SkillPlayInstance {
    private t = 0;
    private aim = 0;
    private power = 0;
    private charging = false;
    private aimDir = 0;
    private thrown = 0;
    private hits = 0;
    private flight = 0;
    private landing = 0;
    private readonly amp: number;
    private readonly speed: number;
    private readonly ph: number;
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        this.amp = tuning.ampMin + this.rng() * (tuning.ampMax - tuning.ampMin);
        this.speed = tuning.speedMin + this.rng() * (tuning.speedMax - tuning.speedMin);
        this.ph = this.rng() * 6.28;
    }

    /** 靶心目前位置（-1～1） */
    boardX(): number { return this.amp * Math.sin(this.t * this.speed + this.ph); }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.aim = clamp(this.aim + this.aimDir * AIM_RATE * dt, -1, 1);
        if (this.charging) this.power = Math.min(1, this.power + CHARGE_RATE * dt);
        this.flight = Math.max(0, this.flight - dt);
        if (this.t >= 30) this.finish('timeout');
        if (this.thrown >= DAGGER_THROWS && this.flight <= 0) this.finish('clear');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'aim_left') { this.aimDir = down ? -1 : (this.aimDir === -1 ? 0 : this.aimDir); return; }
        if (id === 'aim_right') { this.aimDir = down ? 1 : (this.aimDir === 1 ? 0 : this.aimDir); return; }
        if (id !== 'charge') return;
        if (down) { this.charging = true; this.power = 0; return; }
        if (!this.charging || this.thrown >= DAGGER_THROWS) { this.charging = false; return; }
        this.charging = false;
        this.landing = daggerLanding(this.aim, this.power);
        if (daggerHits(this.landing, this.boardX())) this.hits += 1;
        this.thrown += 1;
        this.flight = FLIGHT_SEC;
        this.power = 0;
    }

    private finish(why: string): void {
        const outcome = this.hits >= DAGGER_SUCCESS_HITS ? 'success' : this.hits >= DAGGER_DRAW_HITS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.hits / DAGGER_THROWS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'board', dx: this.boardX() * 0.3 },
            { id: 'blade', dx: this.aim * 0.3, value: this.power, tint: this.charging ? 'hot' : 'none' },
            { id: 'trail', visible: this.flight > 0, dx: this.landing * 0.3, tint: daggerHits(this.landing, this.boardX()) ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.dagger.status', statusArgs: [String(Math.min(this.thrown + 1, DAGGER_THROWS)), String(DAGGER_THROWS), String(this.hits)],
            progress: clamp(this.hits / DAGGER_THROWS, 0, 1),
            twistKey: 'life.play.dagger.twist', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const DAGGER_ENTRY: SkillPlayEntry = { def: DAGGER_DEF, create: (rng) => new DaggerInstance(rng) };
