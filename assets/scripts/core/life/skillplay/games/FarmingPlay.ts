// @spec-source → 生活技能專屬玩法企劃表 farming（種田的）；PROG-2-12013；拖曳改版（總 PM 12/22）
/**
 * FarmingPlay — 種田「拖秧入田」
 * 水牛拉著一排 8 個田格往左走，走出畫面後會從右邊繞回來。從左下的秧把拖一株秧苗，放在空田格正中央就種下。
 * 放歪、或放在種過的格子上都算歪一株（失誤）；沒拖到田裡就放手，秧苗回到秧把，不算失誤。
 * 專屬變化：隨機天氣——雨天田走得慢、判定寬；旱天走得快、判定窄（數值見設定檔）。
 */
import tuning from '../../../../../resources/data/skill-play-farming.json';
import type { ArtPart, PlayControl, PlayView, PartState, SkillPlayDef, SkillPlayEntry, SkillPlayInstance, PlayResult } from '../SkillPlayTypes';
import { clamp } from '../SkillPlayTypes';
import type { DragInput } from '../SkillPlayDrag';

export const FARM_CELLS = 8;
export const FARM_MISS_OK: number = tuning.missOk;
/** 秧把中心與田格列中心（操作區 0..1 座標，左下為原點） */
export const FARM_TRAY = { x: 0.16, y: 0.16 };
export const FARM_ROW_Y = 0.62;
const PITCH = 0.2;
const CELL = { w: 0.17, h: 0.3 };
const SEED = { w: 0.1, h: 0.18 };
const TRAY_REACH = 0.15;
/** 田格中心超出這個範圍就不畫、也種不到 */
const EDGE = 0.09;
type Weather = 'rain' | 'normal' | 'dry';

const art: ArtPart[] = [
    { id: 'bg', slot: 'background', shape: 'range_field', sprite: 'life/skill-art/popups/farming', source: 'existing', fx: 0, fy: 0, fw: 1, fh: 1 },
    ...Array.from({ length: FARM_CELLS }, (_, i): ArtPart => ({
        id: `cell${i}`, slot: 'target', shape: 'paddy_cell', source: 'vector',
        fx: 0.5 - CELL.w / 2, fy: FARM_ROW_Y - CELL.h / 2, fw: CELL.w, fh: CELL.h, missingArt: i === 0 ? '田地格（水田一格，可插秧）' : undefined,
    })),
    ...Array.from({ length: FARM_CELLS }, (_, i): ArtPart => ({
        id: `plant${i}`, slot: 'target', shape: 'seedling', source: 'vector',
        fx: 0.5 - SEED.w / 2, fy: FARM_ROW_Y - SEED.h / 2, fw: SEED.w, fh: SEED.h,
    })),
    ...[-0.05, 0, 0.05].map((dx, i): ArtPart => ({
        id: `bundle${i}`, slot: 'tool', shape: 'seedling', source: 'vector',
        fx: FARM_TRAY.x + dx - 0.06, fy: FARM_TRAY.y - 0.12, fw: 0.12, fh: 0.24, missingArt: i === 0 ? '秧把（一束秧苗）' : undefined,
    })),
    { id: 'mud', slot: 'feedback', shape: 'mud_splash', source: 'vector', fx: 0.44, fy: 0.44, fw: 0.12, fh: 0.12, missingArt: '泥點（三幀飛濺）' },
    { id: 'seed', slot: 'tool', shape: 'seedling', source: 'vector', fx: 0.5 - SEED.w / 2, fy: 0.5 - SEED.h / 2, fw: SEED.w, fh: SEED.h, missingArt: '秧苗（一小把綠苗）' },
];
const controls: PlayControl[] = [
    { id: 'field', labelKey: '', kind: 'drag', shape: 'drag_area', fx: 0, fy: 0, fw: 1, fh: 1 },
];

export const FARM_DEF: SkillPlayDef = {
    skillId: 'farming', nameKey: 'life.play.farming.name', hintKey: 'life.play.farming.hint3',
    coreOp: '從秧把拖秧苗，放進移動田格的正中央',
    twist: '隨機天氣（雨天田走得慢、判定寬；旱天走得快、判定窄）；放歪的算失誤',
    expGame: 'pack', durationSec: 40, art, controls,
};

class FarmingInstance implements SkillPlayInstance {
    private t = 0;
    private misses = 0;
    private readonly planted: boolean[] = new Array(FARM_CELLS).fill(false);
    private readonly weather: Weather;
    private readonly offset: number;
    private held: { x: number; y: number } | null = null;
    private mud = { x: 0.5, y: 0.5, left: 0 };
    private done: PlayResult | null = null;

    constructor(rng: () => number) {
        const r = rng();
        this.weather = r < 0.33 ? 'rain' : r < 0.66 ? 'normal' : 'dry';
        this.offset = rng() * PITCH * FARM_CELLS;
    }

    private get cfg(): { speed: number; window: number } { return tuning[this.weather]; }

    /** 第 i 格目前的中心 x（一排繞圈走） */
    private cellX(i: number): number {
        const span = PITCH * FARM_CELLS;
        const raw = (i * PITCH + this.offset - this.t * this.cfg.speed) % span;
        return (raw + span) % span - PITCH / 2;
    }

    private shown(i: number): boolean { const x = this.cellX(i); return x >= EDGE && x <= 1 - EDGE; }

    private count(): number { return this.planted.filter(Boolean).length; }

    tick(dt: number): void {
        if (this.done || !(dt > 0)) return;
        this.t += dt;
        this.mud.left = Math.max(0, this.mud.left - dt);
        if (this.count() >= FARM_CELLS) this.finish(this.misses <= FARM_MISS_OK ? 'clear' : 'crooked');
        else if (this.misses > tuning.missMax) this.finish('lost');
        else if (this.t >= FARM_DEF.durationSec) this.finish('timeout');
    }

    press(): void { /* 只用拖曳 */ }

    drag(id: string, d: DragInput): void {
        if (this.done || id !== 'field') return;
        if (d.phase === 'start') {
            this.held = Math.hypot(d.x - FARM_TRAY.x, d.y - FARM_TRAY.y) <= TRAY_REACH ? { x: d.x, y: d.y } : null;
            return;
        }
        if (!this.held) return;
        this.held = { x: d.x, y: d.y };
        if (d.phase === 'end') this.drop(d.x, d.y);
        if (d.phase === 'end' || d.phase === 'cancel') this.held = null;
    }

    private drop(x: number, y: number): void {
        if (Math.abs(y - FARM_ROW_Y) > CELL.h / 2) return; // 沒放到田裡：秧苗回秧把
        this.mud = { x, y, left: 0.35 };
        const i = this.planted.findIndex((p, k) => !p && this.shown(k) && Math.abs(this.cellX(k) - x) <= this.cfg.window);
        if (i >= 0) this.planted[i] = true;
        else this.misses += 1;
    }

    private finish(why: string): void {
        let outcome: PlayResult['outcome'] = 'fail';
        if (why === 'clear') outcome = 'success';
        else if (why === 'crooked' || (why === 'timeout' && this.count() >= tuning.drawCells)) outcome = 'draw';
        this.held = null;
        this.done = { outcome, bonusRatio: why === 'clear' ? clamp(1 - this.misses / 4, 0, 1) : 0, endedBy: why };
    }

    view(): PlayView {
        const parts: PartState[] = [];
        for (let i = 0; i < FARM_CELLS; i++) {
            const dx = this.cellX(i) - 0.5;
            const visible = this.shown(i);
            parts.push({ id: `cell${i}`, dx, visible, value: this.planted[i] ? 1 : 0, tint: this.planted[i] ? 'good' : 'none' });
            parts.push({ id: `plant${i}`, dx, visible: visible && this.planted[i] });
        }
        parts.push({ id: 'mud', dx: this.mud.x - 0.5, dy: this.mud.y - 0.5, visible: this.mud.left > 0 });
        parts.push({ id: 'seed', dx: (this.held?.x ?? 0.5) - 0.5, dy: (this.held?.y ?? 0.5) - 0.5, visible: this.held !== null });
        const n = this.count();
        return {
            parts,
            statusKey: 'life.play.farming.status', statusArgs: [String(n), String(FARM_CELLS), String(this.misses)],
            progress: n / FARM_CELLS,
            twistKey: `life.play.farming.twist2.${this.weather}`, twistArgs: [],
        };
    }

    finished(): boolean { return this.done !== null; }
    result(): PlayResult | null { return this.done; }
}

export const FARM_ENTRY: SkillPlayEntry = { def: FARM_DEF, create: (rng) => new FarmingInstance(rng) };
