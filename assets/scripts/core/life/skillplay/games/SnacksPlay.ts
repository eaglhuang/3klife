// @spec-source → 生活技能專屬玩法企劃表 snacks（做點心）；PROG-2-12013
/**
 * SnacksPlay — 做點心「捏塑點心，掐準蒸熟」
 * 按住「捏」把麵團捏大，放開即停；捏到模板輪廓的樣子（包子／糕／酥三種隨機）再點「入籠」。
 * 入籠後蒸氣計時，要在蒸熟的時間窗內點「揭蓋」；太早是生的，太晚就過熟。
 * 專屬變化：每局點心樣式隨機；捏錯形狀會退回麵團，失誤三次就碎了。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

/** 三種點心的目標捏塑程度（0 扁平 ～ 1 飽滿）：包子、糕、酥 */
export const SNACK_STYLES = [0.35, 0.6, 0.85] as const;
export const SNACK_SHAPE_TOL = 0.06;
export const SNACK_RUIN = 3;
const PINCH_RATE = 0.45;
export const STEAM_LO = 4;
export const STEAM_HI = 6;
export const STEAM_MAX = 8;
const DURATION = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/snacks', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'steamer', slot: 'tool', shape: 'steamer', source: 'vector', fx: 0.4, fy: 0.3, fw: 0.36, fh: 0.36, missingArt: '蒸籠' },
    { id: 'mold', slot: 'target', shape: 'mold', source: 'vector', fx: 0.04, fy: 0.62, fw: 0.3, fh: 0.26, missingArt: '模板輪廓' },
    { id: 'dough', slot: 'target', shape: 'dough', source: 'vector', fx: 0.1, fy: 0.3, fw: 0.22, fh: 0.22, missingArt: '麵團' },
    { id: 'steam', slot: 'feedback', shape: 'steam', source: 'vector', fx: 0.44, fy: 0.62, fw: 0.3, fh: 0.3 },
];
const controls: PlayControl[] = [
    { id: 'pinch', labelKey: 'life.play.snacks.pinch', kind: 'hold', shape: 'hand', fx: 0.04, fy: 0.04, fw: 0.28, fh: 0.2 },
    { id: 'steam', labelKey: 'life.play.snacks.steam', kind: 'tap', shape: 'steamer', fx: 0.36, fy: 0.04, fw: 0.28, fh: 0.2 },
    { id: 'lift', labelKey: 'life.play.snacks.lift', kind: 'tap', shape: 'steam', fx: 0.68, fy: 0.04, fw: 0.28, fh: 0.2 },
];

export const SNACKS_DEF: SkillPlayDef = {
    skillId: 'snacks', nameKey: 'life.play.snacks.name', hintKey: 'life.play.snacks.hint',
    coreOp: '按住捏塑麵團到模板的樣子，點入籠後在蒸熟的時間窗內揭蓋',
    twist: '每局點心樣式隨機（包子、糕、酥）；捏錯形狀會退回麵團，失誤三次碎掉',
    expGame: 'cooking', durationSec: DURATION, art, controls,
};

class SnacksInstance implements SkillPlayInstance {
    private t = 0;
    private shape = 0;
    private pinchDown = false;
    private steaming = false;
    private steamT = 0;
    private mistakes = 0;
    private done: PlayResult | null = null;
    private readonly style: number;

    constructor(rng: () => number) {
        this.style = Math.floor(rng() * SNACK_STYLES.length) % SNACK_STYLES.length;
    }

    private get target(): number { return SNACK_STYLES[this.style]; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.pinchDown && !this.steaming) this.shape = clamp(this.shape + PINCH_RATE * dt, 0, 1);
        if (this.steaming) {
            this.steamT += dt;
            if (this.steamT > STEAM_MAX) { this.finish('burnt', 'fail'); return; }
        }
        if (this.t >= DURATION) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'pinch') { this.pinchDown = down; return; }
        if (!down) return;
        if (id === 'steam') {
            if (this.steaming) return;
            if (Math.abs(this.shape - this.target) <= SNACK_SHAPE_TOL) { this.steaming = true; this.steamT = 0; return; }
            this.mistakes += 1;
            this.shape = 0;
            if (this.mistakes >= SNACK_RUIN) this.finish('ruined', 'fail');
            return;
        }
        if (id === 'lift' && this.steaming) {
            if (this.steamT < STEAM_LO) this.finish('raw', 'fail');
            else if (this.steamT <= STEAM_HI) this.finish('clear', this.mistakes === 0 ? 'success' : 'draw');
            else this.finish('overdone', 'draw');
        }
    }

    private finish(endedBy: string, outcome: PlayResult['outcome']): void {
        this.done = { outcome, bonusRatio: endedBy === 'clear' ? clamp(1 - this.mistakes * 0.3, 0, 1) : 0, endedBy };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'dough', value: this.shape, visible: !this.steaming, tint: Math.abs(this.shape - this.target) <= SNACK_SHAPE_TOL ? 'good' : 'none' },
            { id: 'mold', value: this.target },
            { id: 'steamer', value: this.steaming ? 1 : 0 },
            { id: 'steam', value: this.steamT / STEAM_MAX, visible: this.steaming },
        ];
        return {
            parts,
            statusKey: 'life.play.snacks.status', statusArgs: [String(this.mistakes), this.steaming ? this.steamT.toFixed(1) : '0'],
            twistKey: `life.play.snacks.style.${this.style}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const SNACKS_ENTRY: SkillPlayEntry = { def: SNACKS_DEF, create: (rng) => new SnacksInstance(rng) };
