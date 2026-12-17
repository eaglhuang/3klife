// @spec-source → 生活技能專屬玩法企劃表 farming（種田的）；PROG-2-12013
/**
 * FarmingPlay — 種田「插秧節奏」
 * 一排 8 個田格，水牛拉犁的播種頭沿田格往前走；播種頭經過田格中央時點「插秧」就種下一株。
 * 點錯位置（不在田格前）算歪了一株（失誤）。
 * 專屬變化：隨機天氣——雨天田軟（判定寬，一次就種好）；旱天田硬（要點兩下才插得進去，判定窄）。
 */
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';

export const FARM_CELLS = 8;
export const FARM_MISS_OK = 2;
const WEATHER = {
    rain: { window: 0.4, need: 1, speed: 0.6 },
    normal: { window: 0.3, need: 1, speed: 0.7 },
    dry: { window: 0.24, need: 2, speed: 0.8 },
} as const;

const cellArt: ArtPart[] = Array.from({ length: FARM_CELLS }, (_, i) => ({
    id: `cell${i}`, slot: 'target' as const, shape: 'paddy_cell' as const, source: 'vector' as const,
    fx: 0.04 + i * 0.118, fy: 0.36, fw: 0.1, fh: 0.3, missingArt: i === 0 ? '田地格（水田一格，可插秧）' : undefined,
}));
const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/farming', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    ...cellArt,
    { id: 'seed', slot: 'tool', shape: 'seedling', source: 'vector', fx: 0.02, fy: 0.72, fw: 0.1, fh: 0.16, missingArt: '秧苗（一小把綠苗）' },
    { id: 'mud', slot: 'feedback', shape: 'mud_splash', source: 'vector', fx: 0.04, fy: 0.3, fw: 0.1, fh: 0.12, missingArt: '泥點（三幀飛濺）' },
];
const controls: PlayControl[] = [
    { id: 'plant', labelKey: 'life.play.farming.plant', kind: 'tap', shape: 'seedling', fx: 0.3, fy: 0.05, fw: 0.4, fh: 0.22, tint: 'green' },
];

export const FARM_DEF: SkillPlayDef = {
    skillId: 'farming', nameKey: 'life.play.farming.name', hintKey: 'life.play.farming.hint2',
    coreOp: '跟著播種頭的節奏，在田格中央點插秧',
    twist: '隨機天氣（雨天田軟一次就插好；旱天田硬要點兩下）；點歪的算失誤',
    expGame: 'pack', durationSec: 40, art, controls,
};

class FarmingInstance implements SkillPlayInstance {
    private t = 0;
    private head = 0;
    private readonly fill: number[] = new Array(FARM_CELLS).fill(0);
    private misses = 0;
    private flash = 0;
    private readonly weather: keyof typeof WEATHER;
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const r = rng();
        this.weather = r < 0.33 ? 'rain' : r < 0.66 ? 'normal' : 'dry';
    }

    private get cfg() { return WEATHER[this.weather]; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.flash = Math.max(0, this.flash - dt);
        this.head = (this.head + this.cfg.speed * dt) % FARM_CELLS;
        const filled = this.fill.reduce((a, b) => a + Math.min(b, this.cfg.need), 0);
        if (filled >= FARM_CELLS * this.cfg.need) this.finish(this.misses <= FARM_MISS_OK ? 'clear' : 'crooked');
        else if (this.misses > 4) this.finish('lost');
        else if (this.t >= FARM_DEF.durationSec) this.finish('timeout');
    }

    press(id: string, down: boolean): void {
        if (this.done || !down || id !== 'plant') return;
        const near = Math.round(this.head);
        const c = near % FARM_CELLS;
        if (Math.abs(this.head - near) <= this.cfg.window && this.fill[c] < this.cfg.need) {
            this.fill[c] += 1;
            this.flash = 0.35;
        } else {
            this.misses += 1;
        }
    }

    private finish(why: string): void {
        const filled = this.fill.reduce((a, b) => a + Math.min(b, this.cfg.need), 0) / (FARM_CELLS * this.cfg.need);
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'crooked') outcome = 'draw';
        else if (why === 'timeout' && filled >= 0.75) outcome = 'draw';
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.misses / 4, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let i = 0; i < FARM_CELLS; i++) {
            const f = Math.min(this.fill[i], this.cfg.need) / this.cfg.need;
            parts.push({ id: `cell${i}`, value: f, tint: f >= 1 ? 'good' : f > 0 ? 'ok' : 'none' });
        }
        parts.push({ id: 'seed', dx: (this.head / FARM_CELLS) * 0.88 });
        parts.push({ id: 'mud', dx: (this.head / FARM_CELLS) * 0.88, visible: this.flash > 0 });
        const filled = this.fill.reduce((a, b) => a + Math.min(b, this.cfg.need), 0);
        return {
            parts,
            statusKey: 'life.play.farming.status', statusArgs: [String(filled), String(FARM_CELLS * this.cfg.need), String(this.misses)],
            progress: filled,
            twistKey: `life.play.farming.twist.${this.weather}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FARM_ENTRY: SkillPlayEntry = { def: FARM_DEF, create: (rng) => new FarmingInstance(rng) };
