// @spec-source → 生活技能專屬玩法企劃表 dyeing（染布）；PROG-2-12013
/**
 * DyeingPlay — 染布「調色浸染」
 * 點紅、藍、黃三缸各加一份染料（最多 6 份），按住「浸染」讓布吃色，掐準時間按「撈起」。
 * 撈起時的染料比例與浸染秒數都要接近樣布。浸過頭（超過 7 秒）布就毀了。
 * 專屬變化：每局隨機樣布（染料比例與所需浸染秒數都不同）。
 */
import type { ArtPart, PartState, PartTint, PlayControl, PlayResult, PlayView, SkillPlayDef, SkillPlayEntry, SkillPlayInstance } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const DYE_MAX_UNITS = 6;
export const DYE_MAX_SOAK = 7;
export const DYE_WIN_ERR = 0.25;
export const DYE_DRAW_ERR = 0.5;
const UNIT_SUM = 4;

/** 樣布配方：紅藍黃各幾份（合計 4 份）與要浸幾秒 */
const RECIPES: readonly number[][] = [
    [2, 1, 1], [1, 2, 1], [1, 1, 2], [3, 1, 0], [2, 2, 0], [1, 0, 3],
];
const SOAK_STEPS = [2, 2.5, 3, 3.5, 4] as const;

export function dyeRecipe(rng: () => number): { target: number[]; soak: number } {
    const target = RECIPES[Math.floor(rng() * RECIPES.length) % RECIPES.length];
    const soak = SOAK_STEPS[Math.floor(rng() * SOAK_STEPS.length) % SOAK_STEPS.length];
    return { target, soak };
}

/** 染料原色（只供換算成最接近的命名色，不直接依賴 Registry 以免循環引用） */
const DYE_RGB: [number, number, number][] = [[230, 90, 70], [90, 120, 220], [240, 200, 90]];
const NAMED: { tint: PartTint; rgb: [number, number, number] }[] = [
    { tint: 'item0', rgb: [230, 90, 70] },
    { tint: 'item4', rgb: [90, 160, 220] },
    { tint: 'item2', rgb: [240, 200, 90] },
    { tint: 'item3', rgb: [170, 110, 190] },
    { tint: 'item1', rgb: [120, 190, 90] },
    { tint: 'black_tea', rgb: [90, 50, 40] },
];

/** 依配方（三色份數）換算成最接近的命名色 */
export function nearestTint(units: number[]): PartTint {
    const total = units.reduce((a, b) => a + b, 0);
    if (total === 0) return 'none';
    const mix = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) mix[k] += (units[i] / total) * DYE_RGB[i][k];
    let best: PartTint = 'none';
    let bestD = Infinity;
    for (const n of NAMED) {
        const d = (n.rgb[0] - mix[0]) ** 2 + (n.rgb[1] - mix[1]) ** 2 + (n.rgb[2] - mix[2]) ** 2;
        if (d < bestD) { bestD = d; best = n.tint; }
    }
    return best;
}

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'craft_wall', sprite: 'life/skill-art/popups/dyeing', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    { id: 'sample', slot: 'target', shape: 'sample_cloth', source: 'vector', fx: 0.6, fy: 0.5, fw: 0.3, fh: 0.2, labelKey: 'life.play.dyeing.sample', missingArt: '樣布（一塊要照著染的布）' },
    { id: 'vat', slot: 'target', shape: 'dye_vat', source: 'vector', fx: 0.08, fy: 0.3, fw: 0.36, fh: 0.4, missingArt: '染缸（陶缸，裡面是染液）' },
    { id: 'pole', slot: 'tool', shape: 'bamboo_pole', source: 'vector', fx: 0.46, fy: 0.42, fw: 0.1, fh: 0.4, missingArt: '竹竿（掛布用，可上下）' },
    { id: 'ripple', slot: 'feedback', shape: 'ripple', source: 'vector', fx: 0.1, fy: 0.22, fw: 0.32, fh: 0.12, missingArt: '染液漣漪（三幀）' },
];

const controls: PlayControl[] = [
    { id: 'red', labelKey: 'life.play.dyeing.red', kind: 'tap', shape: 'dye_vat', fx: 0.02, fy: 0.02, fw: 0.16, fh: 0.2, tint: 'item0' },
    { id: 'blue', labelKey: 'life.play.dyeing.blue', kind: 'tap', shape: 'dye_vat', fx: 0.2, fy: 0.02, fw: 0.16, fh: 0.2, tint: 'item4' },
    { id: 'yellow', labelKey: 'life.play.dyeing.yellow', kind: 'tap', shape: 'dye_vat', fx: 0.38, fy: 0.02, fw: 0.16, fh: 0.2, tint: 'item2' },
    { id: 'dip', labelKey: 'life.play.dyeing.dip', kind: 'hold', shape: 'bamboo_pole', fx: 0.57, fy: 0.02, fw: 0.16, fh: 0.2, tint: 'oolong' },
    { id: 'lift', labelKey: 'life.play.dyeing.lift', kind: 'tap', shape: 'button', fx: 0.76, fy: 0.02, fw: 0.2, fh: 0.2, tint: 'gold' },
];

export const DYE_DEF: SkillPlayDef = {
    skillId: 'dyeing', nameKey: 'life.play.dyeing.name', hintKey: 'life.play.dyeing.hint',
    coreOp: '在三個染缸點選配比，使染出的布色接近樣布',
    twist: '每局隨機樣布（染料比例與所需浸染秒數不同）；浸得越久越深，要掐時間撈起',
    expGame: 'medicine', durationSec: 30, art, controls,
};

class DyeingInstance implements SkillPlayInstance {
    private t = 0;
    private units = [0, 0, 0];
    private soak = 0;
    private dipping = false;
    private done: PlayResult | null = null;
    private readonly target: number[];
    private readonly soakTarget: number;

    constructor(rng: () => number) {
        const r = dyeRecipe(rng);
        this.target = r.target;
        this.soakTarget = r.soak;
    }

    private total(): number { return this.units[0] + this.units[1] + this.units[2]; }

    /** 比例差加浸染秒數差，越小越接近樣布 */
    private error(): number {
        const total = this.total();
        let ratioErr = 0;
        for (let i = 0; i < 3; i++) ratioErr += Math.abs((total ? this.units[i] / total : 0) - this.target[i] / UNIT_SUM);
        return ratioErr / 2 + Math.abs(this.soak - this.soakTarget) / 3;
    }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        if (this.dipping && this.total() > 0) this.soak += dt;
        if (this.soak > DYE_MAX_SOAK) { this.finish('overdye'); return; }
        if (this.t >= DYE_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done) return;
        if (id === 'dip') { this.dipping = down; return; }
        if (!down) return;
        const idx = id === 'red' ? 0 : id === 'blue' ? 1 : id === 'yellow' ? 2 : -1;
        if (idx >= 0) { if (this.total() < DYE_MAX_UNITS) this.units[idx] += 1; return; }
        if (id === 'lift') this.finish(this.total() === 0 ? 'empty' : 'lift');
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'lift') {
            const e = this.error();
            outcome = e <= DYE_WIN_ERR ? 'success' : e <= DYE_DRAW_ERR ? 'draw' : 'fail';
        }
        this.done = { outcome, bonusRatio: clamp(1 - this.error(), 0, 1), endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [
            { id: 'vat', tint: nearestTint(this.units), value: clamp(this.soak / DYE_MAX_SOAK, 0, 1) },
            { id: 'sample', tint: nearestTint(this.target) },
            { id: 'pole', dy: this.dipping ? -0.2 : 0 },
            { id: 'ripple', visible: this.dipping && this.total() > 0 },
        ];
        return {
            parts,
            statusKey: 'life.play.dyeing.status', statusArgs: [String(this.total()), String(this.soak.toFixed(1))],
            progress: clamp(this.soak / this.soakTarget, 0, 1),
            twistKey: `life.play.dyeing.twist.${this.soakTarget >= 3 ? 'deep' : 'light'}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const DYE_ENTRY: SkillPlayEntry = { def: DYE_DEF, create: (rng) => new DyeingInstance(rng) };
