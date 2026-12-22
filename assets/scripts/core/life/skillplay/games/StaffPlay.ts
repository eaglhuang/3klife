// @spec-source → 生活技能專屬玩法企劃表 staff（使棍的）；PROG-2-12013
/**
 * StaffPlay — 棍影「格擋」
 * 敵棍從左、中、右打來，畫面先亮方位提示，在時限內點對應方位格擋；沒擋住就挨一下。
 * 專屬變化：攻擊序列隨機；約三成的攻擊是連擊，提示時限縮短、間隔變短。擋錯方向也算失手。八次中失手的上限見設定檔。
 */
import tuning from '../../../../../resources/data/skill-play-staff.json';
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const STAFF_ATTACKS = 8;
export const STAFF_SUCCESS_FAILS: number = tuning.successFails;
export const STAFF_DRAW_FAILS: number = tuning.drawFails;
const WINDOW_NORMAL: number = tuning.windowNormal;
const WINDOW_COMBO: number = tuning.windowCombo;
const COMBO_CHANCE = 0.3;
const GAP_NORMAL = 1.0;
const GAP_COMBO = 0.3;
const FLASH_SEC = 0.25;
const SPACING = 0.3;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/staff', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'enemy', slot: 'target', shape: 'wrestler', source: 'vector', fx: 0.36, fy: 0.3, fw: 0.28, fh: 0.46, missingArt: '敵方棍手（Q 版，持棍擺架勢）' },
    { id: 'cue', slot: 'target', shape: 'attack_cue', source: 'vector', fx: 0.04, fy: 0.5, fw: 0.92, fh: 0.2, missingArt: '攻擊方位提示（左、中、右三處箭頭，帶倒數環）' },
    { id: 'staff', slot: 'tool', shape: 'staff_rod', source: 'vector', fx: 0.3, fy: 0.22, fw: 0.4, fh: 0.08, missingArt: '長棍（格擋時橫架）' },
    { id: 'spark', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.4, fy: 0.42, fw: 0.2, fh: 0.2, missingArt: '火花（棍棒相擊，三幀）' },
];
const controls: PlayControl[] = [0, 1, 2].map((i) => ({
    id: `block${i}`, labelKey: `life.play.staff2.block${i}`, kind: 'tap' as const, shape: 'staff_rod' as const,
    fx: 0.04 + i * 0.32, fy: 0.02, fw: 0.28, fh: 0.16, tint: 'ok' as const,
}));

export const STAFF_DEF: SkillPlayDef = {
    skillId: 'staff', nameKey: 'life.play.staff2.name', hintKey: 'life.play.staff2.hint2',
    coreOp: '敵棍打來前看方位，點對應位置格擋',
    twist: '攻擊序列隨機；三成為連擊，時限變短；擋錯方向也算失手',
    expGame: 'timing', durationSec: 30, art, controls,
};

/** 一次攻擊：方位 0 左、1 中、2 右；window 為格擋時限 */
interface Attack { side: number; left: number; window: number; combo: boolean; }

class StaffInstance implements SkillPlayInstance {
    private t = 0;
    private gap = 0.8;
    private attack: Attack | null = null;
    private count = 0;
    private blocked = 0;
    private fails = 0;
    private flash = 0;
    private flashSide = 0;
    private flashBlock = false;
    private done: PlayResult | null = null;

    /** 每局敵手快慢不同：提示時限乘上的倍率 */
    private readonly pace: number;

    constructor(private readonly rng: () => number) { this.pace = 1 + (rng() * 2 - 1) * tuning.paceVary; }

    /** 測試用：目前攻擊方位（沒有攻擊回 -1） */
    peekSide(): number { return this.attack ? this.attack.side : -1; }

    private spawn(): void {
        const combo = this.count > 0 && this.rng() < COMBO_CHANCE;
        const window = (combo ? WINDOW_COMBO : WINDOW_NORMAL) * this.pace;
        this.attack = { side: Math.min(2, Math.floor(this.rng() * 3)), left: window, window, combo };
        this.gap = combo ? GAP_COMBO : GAP_NORMAL;
    }

    private resolve(hit: boolean): void {
        if (!this.attack) return;
        if (hit) this.blocked += 1; else this.fails += 1;
        this.flash = FLASH_SEC;
        this.flashSide = this.attack.side;
        this.flashBlock = hit;
        this.attack = null;
        this.count += 1;
        if (this.count >= STAFF_ATTACKS) this.finish('clear');
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        if (this.attack) {
            this.attack.left -= dt;
            if (this.attack.left <= 0) this.resolve(false);
        } else {
            this.gap -= dt;
            if (this.gap <= 0) this.spawn();
        }
        if (!this.done && this.t > 60) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || !this.attack) return;
        const m = /^block(\d)$/.exec(id);
        if (!m) return;
        const side = Number(m[1]);
        this.resolve(side === this.attack.side);
    }

    private finish(why: string): void {
        const outcome = this.fails <= STAFF_SUCCESS_FAILS ? 'success' : this.fails <= STAFF_DRAW_FAILS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.blocked / STAFF_ATTACKS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'enemy', dx: this.attack ? (this.attack.side - 1) * SPACING * 0.3 : 0 },
            { id: 'cue', visible: this.attack !== null, dx: this.attack ? (this.attack.side - 1) * SPACING : 0, value: this.attack ? this.attack.left / this.attack.window : 0 },
            { id: 'staff', visible: this.flash > 0 && this.flashBlock, dx: (this.flashSide - 1) * SPACING },
            { id: 'spark', visible: this.flash > 0, dx: (this.flashSide - 1) * SPACING, tint: this.flashBlock ? 'good' : 'bad' },
        ];
        return {
            parts,
            statusKey: 'life.play.staff2.status', statusArgs: [String(Math.min(this.count + 1, STAFF_ATTACKS)), String(STAFF_ATTACKS), String(this.fails)],
            twistKey: this.attack && this.attack.combo ? 'life.play.staff2.twist.combo' : 'life.play.staff2.twist.normal', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STAFF_ENTRY: SkillPlayEntry = { def: STAFF_DEF, create: (rng) => new StaffInstance(rng) };
