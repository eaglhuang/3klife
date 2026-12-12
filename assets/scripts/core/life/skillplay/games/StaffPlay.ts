// @spec-source → 生活技能專屬玩法企劃表 staff（使棍的）；PROG-2-12013
/**
 * StaffPlay — 棍影「看招拆招」
 * 兩段判斷：敵人起手時先看「方位」（上、中、下），點對應的守位；守對後才露出「招式」，
 * 重招（紅）要「卸力」，輕招（綠）要「格擋」。守錯方位、招式用錯、或超時都算失手。
 * 專屬變化：每局重招比例不同；八招中失手不超過 2 次過關。與耍槍的「看亮靶就刺」不同，這裡要連做兩次選擇。
 */
import type { ArtPart, PartState, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const STAFF_ATTACKS = 8;
export const STAFF_SUCCESS_FAILS = 2;
export const STAFF_DRAW_FAILS = 4;
const READ_WINDOW = 1.2;
const METHOD_WINDOW = 0.9;
const GAP = 0.7;
const FLASH_SEC = 0.25;
const SPACING = 0.12;
const MAX_SEC = 36;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/staff', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'enemy', slot: 'target', shape: 'wrestler', source: 'vector', fx: 0.36, fy: 0.3, fw: 0.28, fh: 0.46, missingArt: '敵方棍手（Q 版，持棍擺架勢）' },
    { id: 'cue', slot: 'target', shape: 'attack_cue', source: 'vector', fx: 0.04, fy: 0.5, fw: 0.92, fh: 0.2, missingArt: '攻擊方位提示（左、中、右三處箭頭，帶倒數環）' },
    { id: 'staff', slot: 'tool', shape: 'staff_rod', source: 'vector', fx: 0.3, fy: 0.22, fw: 0.4, fh: 0.08, missingArt: '長棍（格擋時橫架）' },
    { id: 'spark', slot: 'feedback', shape: 'spark', source: 'vector', fx: 0.4, fy: 0.42, fw: 0.2, fh: 0.2, missingArt: '火花（棍棒相擊，三幀）' },
];
const guardCtl = (i: number): PlayControl => ({
    id: `guard${i}`, labelKey: `life.play.staff.guard${i}`, kind: 'tap', shape: 'staff_rod',
    fx: 0.02 + i * 0.22, fy: 0.02, fw: 0.2, fh: 0.16, tint: 'ok',
});
const controls: PlayControl[] = [
    guardCtl(0), guardCtl(1), guardCtl(2),
    { id: 'block', labelKey: 'life.play.staff.block', kind: 'tap', shape: 'staff_rod', fx: 0.7, fy: 0.02, fw: 0.13, fh: 0.16, tint: 'good' },
    { id: 'parry', labelKey: 'life.play.staff.parry', kind: 'tap', shape: 'staff_rod', fx: 0.85, fy: 0.02, fw: 0.13, fh: 0.16, tint: 'hot' },
];

export const STAFF_DEF: SkillPlayDef = {
    skillId: 'staff', nameKey: 'life.play.staff.name', hintKey: 'life.play.staff.hint',
    coreOp: '先看起手方位守上中下，再看招式選格擋或卸力（兩段判斷）',
    twist: '每局重招比例不同；八招中失手不超過兩次過關',
    expGame: 'timing', durationSec: MAX_SEC, art, controls,
};

type Phase = 'gap' | 'read' | 'method';

class StaffInstance implements SkillPlayInstance {
    private t = 0;
    private phase: Phase = 'gap';
    private left = GAP;
    private height = 0;
    private heavy = false;
    private count = 0;
    private blocked = 0;
    private fails = 0;
    private flash = 0;
    private flashHeight = 0;
    private flashOk = false;
    private done: PlayResult | null = null;
    private readonly heavyChance: number;

    constructor(private readonly rng: () => number) {
        this.heavyChance = 0.35 + this.rng() * 0.3;
    }

    /** 測試用：目前階段、方位（0 上 1 中 2 下）、是否重招（方位守對前不該使用） */
    peek(): { phase: Phase; height: number; heavy: boolean } { return { phase: this.phase, height: this.height, heavy: this.heavy }; }

    private resolve(ok: boolean): void {
        if (ok) this.blocked += 1; else this.fails += 1;
        this.flash = FLASH_SEC;
        this.flashHeight = this.height;
        this.flashOk = ok;
        this.phase = 'gap';
        this.left = GAP;
        this.count += 1;
        if (this.count >= STAFF_ATTACKS) this.finish('clear');
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        this.left -= dt;
        if (this.left <= 0) {
            if (this.phase === 'gap') {
                this.height = Math.min(2, Math.floor(this.rng() * 3));
                this.heavy = this.rng() < this.heavyChance;
                this.phase = 'read';
                this.left = READ_WINDOW;
            } else this.resolve(false);
        }
        if (!this.done && this.t > MAX_SEC) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (this.phase === 'read') {
            const m = /^guard(\d)$/.exec(id);
            if (!m) return;
            if (Number(m[1]) === this.height) { this.phase = 'method'; this.left = METHOD_WINDOW; } else this.resolve(false);
        } else if (this.phase === 'method') {
            if (id === 'block') this.resolve(!this.heavy);
            else if (id === 'parry') this.resolve(this.heavy);
        }
    }

    private finish(why: string): void {
        const outcome = this.fails <= STAFF_SUCCESS_FAILS ? 'success' : this.fails <= STAFF_DRAW_FAILS ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: clamp(this.blocked / STAFF_ATTACKS, 0, 1), endedBy: why };
    }

    view(): PlayView {
        const active = this.phase !== 'gap';
        const parts: PartState[] = [
            { id: 'enemy', dy: active ? (1 - this.height) * SPACING * 0.4 : 0 },
            { id: 'cue', visible: active, dy: active ? (1 - this.height) * SPACING : 0, value: active ? this.left / (this.phase === 'read' ? READ_WINDOW : METHOD_WINDOW) : 0, tint: this.phase === 'method' ? (this.heavy ? 'hot' : 'good') : 'ok' },
            { id: 'staff', visible: this.flash > 0 && this.flashOk, dy: (1 - this.flashHeight) * SPACING },
            { id: 'spark', visible: this.flash > 0, dy: (1 - this.flashHeight) * SPACING, tint: this.flashOk ? 'good' : 'bad' },
        ];
        const twist = this.phase === 'method' ? (this.heavy ? 'heavy' : 'light') : 'read';
        return {
            parts,
            statusKey: 'life.play.staff.status', statusArgs: [String(Math.min(this.count + 1, STAFF_ATTACKS)), String(STAFF_ATTACKS), String(this.fails)],
            twistKey: `life.play.staff.twist.${twist}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const STAFF_ENTRY: SkillPlayEntry = { def: STAFF_DEF, create: (rng) => new StaffInstance(rng) };
