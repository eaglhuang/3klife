/**
 * LifeTimeTint — 大街與店內的時段光線（傍晚淡橘、夜與深夜深藍，夜裡加幾處暖色燈光）。
 * 蓋在場景底圖與小人之上、介面之下；不加 BlockInputEvents、不掛觸控，不攔操作。
 * 色值沿用 life-lighting.json 的 phaseTint（傍晚＝dusk、夜與深夜＝night，深夜再乘 deepNightMultiplier）。
 * 純函式 timeTintSpecOf 不依賴 Cocos，可直接測。
 */
import { Color, Graphics, Node } from 'cc';
import { resolveLightingTarget } from '../../../shared/presentation/lighting/LightingTable';
import type { LightingSeason, LightingTable } from '../../../shared/presentation/lighting/LightingTable';
import { makeBox, newUiNode, placeBox, setBoxColor } from './LifeUiKit';

export interface TimeTintSpec {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    /** 0～255；0 表示不蓋（白天、晨） */
    readonly alpha: number;
    /** 夜裡才有的暖色燈光 */
    readonly warmLamps: boolean;
}

/** 時段 5 傍晚淡橘；6 夜、7 深夜深藍（夜 alpha 約 90～110，小人與招牌仍看得清） */
export const TIME_TINT_ALPHA = { dusk: 60, night: 100, deepNight: 110 } as const;

const NO_TINT: TimeTintSpec = { r: 0, g: 0, b: 0, alpha: 0, warmLamps: false };

/** 時段（slotOfSeq：1～7）＋季節 → 疊層色與 alpha。純函式。 */
export function timeTintSpecOf(table: LightingTable, season: LightingSeason, slot: number): TimeTintSpec {
    if (slot === 5) {
        const t = resolveLightingTarget(table, 'dusk', season, false);
        return { r: Math.round(t.r), g: Math.round(t.g), b: Math.round(t.b), alpha: TIME_TINT_ALPHA.dusk, warmLamps: false };
    }
    if (slot === 6 || slot === 7) {
        const deep = slot === 7;
        const t = resolveLightingTarget(table, 'night', season, deep);
        return {
            r: Math.round(t.r), g: Math.round(t.g), b: Math.round(t.b),
            alpha: deep ? TIME_TINT_ALPHA.deepNight : TIME_TINT_ALPHA.night, warmLamps: true,
        };
    }
    return NO_TINT;
}

/** 暖色燈的位置（占場景寬高的比例，原點左下）與半徑（占短邊比例） */
const LAMPS: readonly { fx: number; fy: number; fr: number }[] = [
    { fx: 0.18, fy: 0.32, fr: 0.16 },
    { fx: 0.5, fy: 0.22, fr: 0.2 },
    { fx: 0.82, fy: 0.36, fr: 0.16 },
    { fx: 0.34, fy: 0.7, fr: 0.12 },
    { fx: 0.7, fy: 0.74, fr: 0.12 },
];
const LAMP_RINGS = 6;
/** 每個燈圓心的總 alpha（由 6 圈疊出柔和漸層） */
const LAMP_ALPHA = 64;

export class LifeTimeTint {
    private readonly box: Node;
    private readonly lamps: Node;
    private readonly lampGraphics: Graphics;
    private ww = 0;
    private hh = 0;

    constructor(parent: Node, private readonly table: LightingTable) {
        this.box = makeBox(parent, 'TimeTint', new Color(0, 0, 0, 0));
        this.lamps = newUiNode('TimeTintLamps', this.box);
        this.lampGraphics = this.lamps.addComponent(Graphics);
        this.box.active = false;
    }

    /** 換向（直橫）或視窗尺寸變動：蓋滿整個世界寬（與天空底同寬高） */
    setSize(ww: number, h: number): void {
        this.ww = ww;
        this.hh = h;
        placeBox(this.box, -ww / 2, -h / 2, ww, h);
        placeBox(this.lamps, 0, 0, ww, h);
    }

    /** 換季、換時段、換向後呼叫：依目前季節與時段更新色與燈 */
    apply(season: LightingSeason, slot: number): void {
        const spec = timeTintSpecOf(this.table, season, slot);
        this.box.active = spec.alpha > 0;
        setBoxColor(this.box, new Color(spec.r, spec.g, spec.b, spec.alpha));
        this.lamps.active = spec.warmLamps;
        if (spec.warmLamps) this.drawLamps();
    }

    private drawLamps(): void {
        const g = this.lampGraphics;
        g.clear();
        const short = Math.min(this.ww, this.hh);
        for (const lamp of LAMPS) {
            const cx = this.ww * lamp.fx;
            const cy = this.hh * lamp.fy;
            const R = short * lamp.fr;
            for (let i = 0; i < LAMP_RINGS; i++) {
                g.fillColor = new Color(255, 190, 110, Math.round(LAMP_ALPHA / LAMP_RINGS));
                g.circle(cx, cy, R * (1 - i / LAMP_RINGS));
                g.fill();
            }
        }
    }
}
