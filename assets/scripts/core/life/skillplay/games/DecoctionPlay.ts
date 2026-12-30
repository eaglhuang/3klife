// @spec-source → 生活技能專屬玩法企劃表 decoction（煎藥）；PROG-2-12013
/**
 * DecoctionPlay — 煎藥「火候守在區間，藥汁濃度出鍋」
 * 按住「搧風」火勢上升，放開火勢慢慢降；火勢守在藥方要的區間時，藥汁濃度才會慢慢變濃。
 * 水會慢慢蒸乾，見底前要點「加水」。濃度落在綠區時點「出鍋」。
 * 專屬變化：每局藥方要的火候區間不同；水乾見底直接失敗。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

/** 三種藥方要的火候區間（0～1） */
export const DECO_RECIPES: readonly { lo: number; hi: number }[] = [
    { lo: 0.3, hi: 0.5 }, { lo: 0.5, hi: 0.7 }, { lo: 0.6, hi: 0.8 },
];
export const DECO_GREEN: readonly [number, number] = [0.6, 0.8];
export const DECO_EDGE: readonly [number, number] = [0.45, 0.9];
const FIRE_UP = 0.5;
const FIRE_DOWN = 0.25;
const WATER_LOSS = 0.05;
const WATER_ADD = 0.25;
const DENSE_RATE = 0.1;
const DURATION = 30;

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/decoction', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'fan', slot: 'tool', shape: 'fan', source: 'vector', fx: 0.04, fy: 0.5, fw: 0.22, fh: 0.26, missingArt: '蒲扇' },
    { id: 'pot', slot: 'target', shape: 'medicine_pot', source: 'vector', partSprite: 'life/skill-art/play/medicine_jar', fx: 0.36, fy: 0.3, fw: 0.3, fh: 0.42, missingArt: '藥鍋' },
    { id: 'fire', slot: 'target', shape: 'heat_gauge', source: 'vector', fx: 0.7, fy: 0.3, fw: 0.08, fh: 0.5, labelKey: 'life.play.decoction.fire', missingArt: '火勢條' },
    { id: 'zone', slot: 'target', shape: 'thermo_band', source: 'vector', fx: 0.8, fy: 0.3, fw: 0.14, fh: 0.5, labelKey: 'life.play.decoction.zone' },
    { id: 'steam', slot: 'feedback', shape: 'steam', source: 'vector', fx: 0.36, fy: 0.72, fw: 0.3, fh: 0.2, missingArt: '藥氣' },
];
const controls: PlayControl[] = [
    { id: 'fan', labelKey: 'life.play.decoction.fan', kind: 'hold', shape: 'fan', fx: 0.04, fy: 0.04, fw: 0.28, fh: 0.2 },
    { id: 'water', labelKey: 'life.play.decoction.water', kind: 'tap', shape: 'drop', fx: 0.36, fy: 0.04, fw: 0.28, fh: 0.2 },
    { id: 'pour', labelKey: 'life.play.decoction.pour', kind: 'tap', shape: 'medicine_pot', fx: 0.68, fy: 0.04, fw: 0.28, fh: 0.2 },
];

export const DECOCTION_DEF: SkillPlayDef = {
    skillId: 'decoction', nameKey: 'life.play.decoction.name', hintKey: 'life.play.decoction.hint',
    coreOp: '按住搧風把火勢守在藥方區間，水少了點加水，濃度落綠區時出鍋',
    twist: '每局藥方要的火候區間不同；水蒸乾見底就失敗',
    expGame: 'medicine', durationSec: DURATION, art, controls,
};

class DecoctionInstance implements SkillPlayInstance {
    private t = 0;
    private fire = 0.2;
    private water = 0.8;
    private density = 0;
    private fanDown = false;
    private done: PlayResult | null = null;
    private readonly recipe: { lo: number; hi: number };
    private readonly recipeIdx: number;

    constructor(rng: () => number) {
        this.recipeIdx = Math.floor(rng() * DECO_RECIPES.length) % DECO_RECIPES.length;
        this.recipe = DECO_RECIPES[this.recipeIdx];
    }

    private get inZone(): boolean { return this.fire >= this.recipe.lo && this.fire <= this.recipe.hi; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.fire = clamp(this.fire + (this.fanDown ? FIRE_UP : -FIRE_DOWN) * dt, 0, 1);
        if (this.inZone) this.density = clamp(this.density + DENSE_RATE * dt, 0, 1);
        this.water = clamp(this.water - WATER_LOSS * dt, 0, 1);
        if (this.water <= 0) { this.finish('dry', 'fail'); return; }
        if (this.t >= DURATION) this.finish('timeout', 'fail');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'fan') { this.fanDown = down; return; }
        if (!down) return;
        if (id === 'water') { this.water = clamp(this.water + WATER_ADD, 0, 1); return; }
        if (id === 'pour') {
            const inGreen = this.density >= DECO_GREEN[0] && this.density <= DECO_GREEN[1];
            const inEdge = this.density >= DECO_EDGE[0] && this.density <= DECO_EDGE[1];
            this.finish('pour', inGreen ? 'success' : inEdge ? 'draw' : 'fail');
        }
    }

    private finish(endedBy: string, outcome: PlayResult['outcome']): void {
        const bonus = outcome === 'success' ? 1 - Math.abs(this.density - (DECO_GREEN[0] + DECO_GREEN[1]) / 2) * 4 : 0;
        this.done = { outcome, bonusRatio: clamp(bonus, 0, 1), endedBy };
    }

    view(): PlayView {
        const inGreen = this.density >= DECO_GREEN[0] && this.density <= DECO_GREEN[1];
        const parts: PartState[] = [
            { id: 'fire', value: this.fire, tint: this.inZone ? 'good' : this.fire > this.recipe.hi ? 'hot' : 'cold' },
            { id: 'zone', value: this.recipe.lo, value2: this.recipe.hi },
            { id: 'pot', value: this.density, tint: inGreen ? 'good' : 'ok' },
            { id: 'steam', visible: this.fanDown, value: this.fire },
        ];
        return {
            parts,
            statusKey: 'life.play.decoction.status', statusArgs: [String(Math.round(this.fire * 100)), String(Math.round(this.density * 100))],
            twistKey: `life.play.decoction.twist.${this.recipeIdx}`, twistArgs: [],
            progress: this.density,
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const DECOCTION_ENTRY: SkillPlayEntry = { def: DECOCTION_DEF, create: (rng) => new DecoctionInstance(rng) };
