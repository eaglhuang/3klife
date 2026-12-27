// @spec-source → 戰場策略相剋與即時將階晉升功能規格書 (doc_spec_0309) §3、§4.2；PROG-2-11159
/**
 * BattleHighlightMoment — 高光時刻（升階、史實合攻、兵種剋制）的演出資料（純邏輯，不依賴 cc）。
 *
 * 只決定「畫什麼光跡、要不要出橫幅」；不碰任何戰鬥規則與數值。
 * 光跡一律是兩端收尖的細弧或細線（不用扁圓盤），座標以單位身體中心為原點。
 *
 * Unity 對照：像一份 VFX ScriptableObject（每種高光一組 Mesh 參數）加上一個「首次才播大字」的旗標表。
 */
import type { CounterMechanicId } from './TroopCounterTactics';

export type HighlightKind = 'ascend' | 'combo' | 'pikeWall' | 'deepRaid' | 'highGround' | 'forestRaid' | 'pikeIntercept';

export const HIGHLIGHT_KIND_BY_MECHANIC: Readonly<Record<CounterMechanicId, HighlightKind>> = {
    JUMA_PIKE_WALL: 'pikeWall',
    DEEP_RAID: 'deepRaid',
    HIGH_GROUND_VOLLEY: 'highGround',
    FOREST_RAID: 'forestRaid',
    PIKE_INTERCEPT: 'pikeIntercept',
};

/** 剋制事件內容（BattleCombatResolver 發出，只給畫面與音效用） */
export interface TroopCounterTriggeredEvent {
    mechanic: CounterMechanicId;
    attackerId: string;
    defenderId: string;
}

export interface HighlightPoint { x: number; y: number }

/** 一道光跡：中心線的取樣點與最粗處寬度；兩端寬度為 0 */
export interface HighlightStroke { points: HighlightPoint[]; width: number }

export interface HighlightStyle {
    /** 外層色與亮芯色（RGB） */
    color: readonly [number, number, number];
    core: readonly [number, number, number];
    sec: number;
    /** 播放期間上移像素（減少動態時不移動） */
    rise: number;
    /** 起始旋轉角（度），播放中轉回 0，做出「劃過」（減少動態時不轉） */
    sweepDeg: number;
}

export const HIGHLIGHT_STYLES: Readonly<Record<HighlightKind, HighlightStyle>> = {
    ascend: { color: [255, 196, 64], core: [255, 248, 214], sec: 0.9, rise: 40, sweepDeg: 0 },
    combo: { color: [255, 132, 56], core: [255, 240, 210], sec: 0.55, rise: 0, sweepDeg: 24 },
    pikeWall: { color: [112, 178, 255], core: [232, 244, 255], sec: 0.65, rise: 14, sweepDeg: 0 },
    pikeIntercept: { color: [112, 178, 255], core: [232, 244, 255], sec: 0.65, rise: 14, sweepDeg: 0 },
    deepRaid: { color: [255, 88, 64], core: [255, 226, 200], sec: 0.5, rise: 0, sweepDeg: -10 },
    highGround: { color: [255, 214, 96], core: [255, 250, 224], sec: 0.55, rise: -18, sweepDeg: 0 },
    forestRaid: { color: [112, 214, 104], core: [232, 255, 220], sec: 0.5, rise: 0, sweepDeg: -10 },
};

const SAMPLES = 10;

function arc(cx: number, cy: number, radius: number, fromDeg: number, toDeg: number, width: number): HighlightStroke {
    const points: HighlightPoint[] = [];
    for (let i = 0; i <= SAMPLES; i += 1) {
        const rad = (fromDeg + (toDeg - fromDeg) * (i / SAMPLES)) * Math.PI / 180;
        points.push({ x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius });
    }
    return { points, width };
}

function line(x1: number, y1: number, x2: number, y2: number, width: number): HighlightStroke {
    const points: HighlightPoint[] = [];
    for (let i = 0; i <= SAMPLES; i += 1) {
        const k = i / SAMPLES;
        points.push({ x: x1 + (x2 - x1) * k, y: y1 + (y2 - y1) * k });
    }
    return { points, width };
}

/**
 * 某種高光的光跡組。
 * @param dir 攻擊方向（+1 往右、-1 往左），只影響突襲類的斜向
 */
export function highlightStrokes(kind: HighlightKind, dir: 1 | -1 = 1): HighlightStroke[] {
    switch (kind) {
        case 'ascend':
            return [
                line(-46, -40, -46, 44, 8), line(-24, -20, -24, 84, 10), line(26, -26, 26, 74, 10), line(48, -42, 48, 34, 8),
                arc(0, 34, 52, 35, 145, 9),
            ];
        case 'combo':
            return [arc(-30, -26, 78, -5, 100, 13), arc(30, -26, 78, 80, 185, 13)];
        case 'pikeWall':
        case 'pikeIntercept':
            return [-2, -1, 0, 1, 2].map((i) => line(i * 17, -42, i * 31, 52 - Math.abs(i) * 8, 9));
        case 'highGround':
            return [-1, 0, 1].map((i) => line(i * 30 - 26, 108 - Math.abs(i) * 12, i * 22, 0, 8));
        case 'deepRaid':
        case 'forestRaid':
            return [-1, 0, 1].map((i) => line(-76 * dir, i * 24 + 8, 76 * dir, i * 24 - 8, i === 0 ? 11 : 7));
    }
}

/** 光跡中心線轉成收尖的多邊形外框（上緣順向、下緣逆向）；scale 用來畫較細的亮芯 */
export function taperOutline(stroke: HighlightStroke, scale = 1): HighlightPoint[] {
    const pts = stroke.points;
    const left: HighlightPoint[] = [];
    const right: HighlightPoint[] = [];
    for (let i = 0; i < pts.length; i += 1) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const len = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
        const half = (stroke.width * scale / 2) * Math.sin(Math.PI * (i / (pts.length - 1)));
        const nx = -(next.y - prev.y) / len * half;
        const ny = (next.x - prev.x) / len * half;
        left.push({ x: pts[i].x + nx, y: pts[i].y + ny });
        right.push({ x: pts[i].x - nx, y: pts[i].y - ny });
    }
    return left.concat(right.reverse());
}

/** 中央橫幅只在同一個鍵這一場第一次出現時播（之後只留光跡與跳字，避免洗版） */
export class HighlightBannerOnce {
    private readonly seen = new Set<string>();

    take(key: string): boolean {
        if (this.seen.has(key)) return false;
        this.seen.add(key);
        return true;
    }

    reset(): void { this.seen.clear(); }
}
