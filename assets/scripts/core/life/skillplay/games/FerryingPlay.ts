// @spec-source → 生活技能專屬玩法企劃表 ferrying（撐船的）；PROG-2-12013
/**
 * FerryingPlay — 撐船「撐篙過河」
 * 左右交替點篙，船往前進；同一邊連點會讓船頭偏向另一邊。水流會一直把船往側邊推。
 * 船頭要對準對岸渡口（船身位置接近中線）；途中兩處漩渦要避開，撞上就翻船失敗。
 * 專屬變化：隨機水流方向與強度（水急時要多修正）；漩渦位置每局不同。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const FERRY_STROKE = 0.045;
export const FERRY_SIDE = 0.03;
export const FERRY_COOLDOWN = 0.3;
export const FERRY_WHIRL_AT = [0.35, 0.7] as const;
const WHIRL_HIT = 0.25;
const ON_TARGET = 0.2;
const CURRENT = { calm: 0.02, strong: 0.045 } as const;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'pond', sprite: 'life/skill-art/popups/ferrying', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'dock', slot: 'target', shape: 'dock', source: 'vector', fx: 0.3, fy: 0.84, fw: 0.4, fh: 0.12, missingArt: '渡口（木棧橋）' },
    { id: 'whirl0', slot: 'target', shape: 'whirlpool', source: 'vector', fx: 0.4, fy: 0.5, fw: 0.2, fh: 0.12, missingArt: '漩渦（水面螺旋）' },
    { id: 'whirl1', slot: 'target', shape: 'whirlpool', source: 'vector', fx: 0.4, fy: 0.2, fw: 0.2, fh: 0.12 },
    { id: 'boat', slot: 'target', shape: 'boat', source: 'vector', fx: 0.4, fy: 0.08, fw: 0.2, fh: 0.16, missingArt: '小船（船頭朝上，可見竹篙）' },
    { id: 'pole', slot: 'tool', shape: 'pole', source: 'vector', fx: 0.44, fy: 0.02, fw: 0.12, fh: 0.2, missingArt: '竹篙' },
    { id: 'splash', slot: 'feedback', shape: 'splash', source: 'vector', fx: 0.36, fy: 0.02, fw: 0.28, fh: 0.12, missingArt: '水花（三幀）' },
];
const controls: PlayControl[] = [
    { id: 'pole_left', labelKey: 'life.play.ferrying.left', kind: 'tap', shape: 'pole', fx: 0.04, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'oolong' },
    { id: 'pole_right', labelKey: 'life.play.ferrying.right', kind: 'tap', shape: 'pole', fx: 0.56, fy: 0.04, fw: 0.4, fh: 0.2, tint: 'oolong' },
];

export const FERRY_DEF: SkillPlayDef = {
    skillId: 'ferrying', nameKey: 'life.play.ferrying.name', hintKey: 'life.play.ferrying.hint',
    coreOp: '左右交替點篙前進，修正水流把船頭對準渡口',
    twist: '隨機水流（平水或急流）；兩處漩渦位置每局不同，撞上翻船',
    expGame: 'fishing', durationSec: 40, art, controls,
};

class FerryingInstance implements SkillPlayInstance {
    private t = 0;
    /** 前進進度 0～1（1 為對岸） */
    private progress = 0;
    /** 船身側向位置 -1～1（0 為正中） */
    private lateral = 0;
    private lastSide: 'left' | 'right' | null = null;
    private cooldown = 0;
    private flash = 0;
    private readonly drift: number;
    private readonly whirlX: [number, number];
    private readonly crossed = [false, false];
    private done: PlayResult | null = null;
    private readonly strong: boolean;

    constructor(rng: () => number) {
        this.strong = rng() < 0.5;
        this.drift = (rng() < 0.5 ? -1 : 1) * CURRENT[this.strong ? 'strong' : 'calm'];
        const sign = () => (rng() < 0.5 ? -1 : 1);
        this.whirlX = [sign() * (0.4 + rng() * 0.2), sign() * (0.4 + rng() * 0.2)];
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.cooldown = Math.max(0, this.cooldown - dt);
        this.flash = Math.max(0, this.flash - dt);
        this.lateral = clamp(this.lateral + this.drift * dt, -1, 1);
        for (let i = 0; i < FERRY_WHIRL_AT.length; i++) {
            if (!this.crossed[i] && this.progress >= FERRY_WHIRL_AT[i]) {
                this.crossed[i] = true;
                if (Math.abs(this.lateral - this.whirlX[i]) < WHIRL_HIT) { this.finish('whirl'); return; }
            }
        }
        if (this.progress >= 1) {
            this.finish(Math.abs(this.lateral) <= ON_TARGET ? 'clear' : Math.abs(this.lateral) <= 0.45 ? 'off' : 'drift');
        } else if (this.t >= FERRY_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || this.cooldown > 0) return;
        if (id !== 'pole_left' && id !== 'pole_right') return;
        const side = id === 'pole_left' ? 'left' : 'right';
        const alternate = this.lastSide !== null && this.lastSide !== side;
        this.progress = clamp(this.progress + (alternate ? FERRY_STROKE : FERRY_STROKE * 0.4), 0, 1);
        this.lateral = clamp(this.lateral + (side === 'left' ? FERRY_SIDE : -FERRY_SIDE), -1, 1);
        this.lastSide = side;
        this.cooldown = FERRY_COOLDOWN;
        this.flash = 0.3;
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'off') outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - Math.abs(this.lateral) * 2, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'boat', dx: this.lateral * 0.3, dy: -this.progress * 0.6, tint: Math.abs(this.lateral) > 0.45 ? 'bad' : 'good' },
            { id: 'whirl0', dx: this.whirlX[0] * 0.3 },
            { id: 'whirl1', dx: this.whirlX[1] * 0.3 },
            { id: 'pole', tint: this.lastSide === 'left' ? 'item2' : this.lastSide === 'right' ? 'item4' : 'oolong' },
            { id: 'splash', visible: this.flash > 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.ferrying.status', statusArgs: [String(Math.round(this.progress * 100)), String(Math.round(Math.abs(this.lateral) * 100))],
            twistKey: `life.play.ferrying.twist.${this.strong ? 'strong' : 'calm'}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FERRY_ENTRY: SkillPlayEntry = { def: FERRY_DEF, create: (rng) => new FerryingInstance(rng) };
