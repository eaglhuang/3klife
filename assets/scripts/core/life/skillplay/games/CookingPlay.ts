// @spec-source → 生活技能專屬玩法企劃表 cooking_brew（烹飪）；PROG-2-12013
/**
 * CookingPlay — 烹飪「照單下鍋，顧好火候」
 * 菜單隨機抽三樣食材，要照順序一樣一樣下鍋；灶火會隨機暴衝，火太旺鍋子的焦度就一直漲，
 * 要點「搧風」壓火。下錯食材算失誤，焦度滿了菜就燒焦。
 * 專屬變化：每局菜單與順序隨機、暴衝時機隨機；零失誤成功、一次失誤平手。
 */
import type { ArtPart, PlayControl, PlayView, PartState, PartTint, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const COOK_STEPS = 3;
export const COOK_INGREDIENTS = 4;
export const COOK_FLARE_FLAME = 0.55;
const FLAME_BASE = 0.35;
const FAN_DROP = 0.3;
const BURN_RATE = 0.5;
const FIRE_TINTS: PartTint[] = ['item0', 'item1', 'item2', 'item3'];

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'kitchen_wall', sprite: 'life/skill-art/popups/cooking_brew', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'ticket', slot: 'target', shape: 'recipe_ticket', source: 'vector', fx: 0.04, fy: 0.62, fw: 0.34, fh: 0.3, missingArt: '菜單單據（木牌，附三格食材欄）' },
    { id: 'wok', slot: 'tool', shape: 'wok', source: 'vector', partSprite: 'life/skill-art/play/wok', fx: 0.44, fy: 0.42, fw: 0.3, fh: 0.28, missingArt: '鍋內三種成品（三種菜色的鍋內樣子）' },
    { id: 'flame', slot: 'feedback', shape: 'flame', source: 'vector', fx: 0.46, fy: 0.3, fw: 0.26, fh: 0.18, missingArt: '灶火（小火、旺火、暴衝三階）' },
    { id: 'burn', slot: 'target', shape: 'burn_gauge', source: 'vector', fx: 0.82, fy: 0.3, fw: 0.08, fh: 0.5 },
];
for (let i = 0; i < COOK_STEPS; i++) {
    art.push({ id: `want${i}`, slot: 'target', shape: 'ingredient', source: 'vector', fx: 0.06 + i * 0.1, fy: 0.64, fw: 0.09, fh: 0.14 });
}
const controls: PlayControl[] = [];
for (let i = 0; i < COOK_INGREDIENTS; i++) {
    controls.push({ id: `ing${i}`, labelKey: `life.play.cooking.ing.${i}`, kind: 'tap', shape: 'ingredient', fx: 0.04 + i * 0.12, fy: 0.04, fw: 0.11, fh: 0.2, tint: FIRE_TINTS[i] });
}
controls.push({ id: 'fan', labelKey: 'life.play.cooking.fan', kind: 'tap', shape: 'fan', fx: 0.56, fy: 0.04, fw: 0.28, fh: 0.2, tint: 'ok' });

export const COOKING_DEF: SkillPlayDef = {
    skillId: 'cooking_brew', nameKey: 'life.play.cooking.name', hintKey: 'life.play.cooking.hint2',
    coreOp: '照菜單順序點食材下鍋，同時點搧風壓住暴衝的火',
    twist: '每局隨機菜單順序；灶火隨機暴衝；下錯食材失誤，焦度滿燒焦',
    expGame: 'cooking', durationSec: 30, art, controls,
};

class CookingInstance implements SkillPlayInstance {
    private t = 0;
    private flame = FLAME_BASE;
    private flareIn: number;
    private flareLeft = 0;
    private burn = 0;
    private mistakes = 0;
    private step = 0;
    private readonly recipe: number[];
    private done: PlayResult | null = null;

    constructor(private readonly rng: () => number) {
        const pool = [0, 1, 2, 3];
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1)) % (i + 1);
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        this.recipe = pool.slice(0, COOK_STEPS);
        this.flareIn = 2 + rng() * 2;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flareIn -= dt;
        if (this.flareIn <= 0) {
            this.flareLeft = 1.5;
            this.flareIn = 3 + this.rng() * 3;
        }
        if (this.flareLeft > 0) {
            this.flareLeft -= dt;
            this.flame = clamp(this.flame + 0.6 * dt, 0, 1);
        } else {
            this.flame = clamp(this.flame - 0.25 * dt, FLAME_BASE, 1);
        }
        if (this.flame > COOK_FLARE_FLAME) this.burn += (this.flame - COOK_FLARE_FLAME) * BURN_RATE * dt * 2;
        if (this.burn >= 1) { this.burn = 1; this.finish('burn'); return; }
        if (this.t >= COOKING_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down) return;
        if (id === 'fan') { this.flame = clamp(this.flame - FAN_DROP, FLAME_BASE, 1); this.flareLeft = 0; return; }
        const m = /^ing(\d)$/.exec(id);
        if (!m) return;
        if (Number(m[1]) === this.recipe[this.step]) {
            this.step += 1;
            if (this.step >= COOK_STEPS) this.finish('clear');
        } else {
            this.mistakes += 1;
            this.burn = Math.min(1, this.burn + 0.1);
        }
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = this.mistakes === 0 ? 'success' : this.mistakes === 1 ? 'draw' : 'fail';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.burn, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'flame', value: this.flame, tint: this.flame > COOK_FLARE_FLAME ? 'hot' : 'ok' },
            { id: 'burn', value: this.burn, tint: this.burn > 0.7 ? 'bad' : 'ok' },
            { id: 'wok', value: this.step / COOK_STEPS },
            ...this.recipe.map((ing, i) => ({ id: `want${i}`, tint: FIRE_TINTS[ing], visible: i >= this.step, value: i === this.step ? 1 : 0.5 })),
        ];
        return {
            parts,
            statusKey: 'life.play.cooking.status', statusArgs: [String(this.step), String(COOK_STEPS), String(this.mistakes)],
            progress: this.step / COOK_STEPS,
            twistKey: this.flareLeft > 0 ? 'life.play.cooking.twist.flare' : 'life.play.cooking.twist.calm', twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const COOKING_ENTRY: SkillPlayEntry = { def: COOKING_DEF, create: (rng) => new CookingInstance(rng) };
