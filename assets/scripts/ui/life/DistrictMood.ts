/**
 * DistrictMood — 同一份街景的冬、夜、雨三種樣子：整體染色＋一層天氣標記（純資料，不依賴 cc）。
 * 參數在 data/district/moods.json。順序固定、不用亂數，同一張地圖每次長得一樣。
 * 天氣層要畫在積木上面、店名招牌下面，名字才讀得清楚。
 * Unity 對照：像一組 ScriptableObject 的色調＋粒子擺位。
 */
import { multiplyTint } from './DistrictAssembly';
import type { DistrictDraw } from './DistrictAssembly';

export type DistrictMoodId = 'winter' | 'night' | 'rain';

export interface DistrictMoodSpec {
    readonly season?: 'winter';
    readonly tint: string;
    readonly flakes?: { count: number; color: string; min: number; max: number; alpha: number };
    readonly caps?: { color: string; alpha: number };
    readonly glows?: { color: string; pieces: readonly string[]; radius: number; windows: number; windowPieces: readonly string[]; alpha: number };
    readonly streaks?: { count: number; color: string; length: number; slant: number; width: number; alpha: number };
    readonly puddles?: { color: string; alpha: number; count: number };
}

/** 一個天氣標記；x、y 是左下角（地圖座標，y 向上）。streak＝從 (x,y) 到 (x+w,y+h) 的線 */
export interface DistrictMark {
    readonly kind: 'cap' | 'flake' | 'glow' | 'puddle' | 'streak';
    readonly x: number; readonly y: number; readonly w: number; readonly h: number;
    readonly color: string; readonly alpha: number; readonly thick?: number;
}

/** 染色：素色塊與它的各個部件、有圖的積木，全部乘上同一個顏色 */
export function tintDistrict(draws: readonly DistrictDraw[], spec: DistrictMoodSpec): DistrictDraw[] {
    return draws.map((d) => ({
        ...d,
        tint: d.art ? multiplyTint(d.tint, spec.tint) : multiplyTint(d.tint ?? d.color, spec.tint),
        parts: d.parts.map(([kind, color, ...n]) => [kind, color ? multiplyTint(color, spec.tint)! : color, ...n] as const),
    }));
}

/** 第 i 個標記的 0～1 位置（低差異數列，撒得均勻又固定） */
const spread = (i: number, step: number): number => (i * step) % 1;

export function districtWeather(width: number, height: number, draws: readonly DistrictDraw[], spec: DistrictMoodSpec): DistrictMark[] {
    const out: DistrictMark[] = [];
    const pieces = draws.filter((d) => d.kind === 'piece');
    if (spec.puddles) {
        const { color, alpha, count } = spec.puddles;
        const roads = draws.filter((d) => d.kind === 'road');
        for (let i = 0; i < count && roads.length > 0; i++) {
            const r = roads[i % roads.length];
            const at = 0.15 + spread(i, 0.618) * 0.7;
            out.push({ kind: 'puddle', x: r.x + r.w * at - 30, y: r.y + r.h * at - 9, w: 60, h: 18, color, alpha });
        }
    }
    if (spec.caps) {
        // 積雪：屋子與樹的頂端一抹白
        for (const d of pieces) {
            if (d.h < 90) continue;
            out.push({ kind: 'cap', x: d.x + d.w * 0.22, y: d.y + d.h * 0.86, w: d.w * 0.56, h: d.h * 0.12, color: spec.caps.color, alpha: spec.caps.alpha });
        }
    }
    if (spec.glows) {
        const g = spec.glows;
        for (const d of pieces) {
            if (g.pieces.indexOf(d.piece) >= 0) {
                out.push({ kind: 'glow', x: d.x + d.w / 2 - g.radius, y: d.y + d.h * 0.7 - g.radius, w: g.radius * 2, h: g.radius * 2, color: g.color, alpha: g.alpha });
            } else if (g.windowPieces.indexOf(d.piece) >= 0) {
                // 屋子亮兩扇窗
                const w = d.w * g.windows;
                for (const at of [0.27, 0.73]) out.push({ kind: 'glow', x: d.x + d.w * at - w / 2, y: d.y + d.h * 0.2, w, h: w * 0.8, color: g.color, alpha: 0.9 });
            }
        }
    }
    if (spec.flakes) {
        const f = spec.flakes;
        for (let i = 0; i < f.count; i++) {
            const size = f.min + spread(i, 0.382) * (f.max - f.min);
            out.push({ kind: 'flake', x: spread(i, 0.754877) * (width - size), y: spread(i, 0.569840) * (height - size), w: size, h: size, color: f.color, alpha: f.alpha });
        }
    }
    if (spec.streaks) {
        const s = spec.streaks;
        for (let i = 0; i < s.count; i++) {
            out.push({ kind: 'streak', x: spread(i, 0.754877) * (width - s.slant) + s.slant, y: spread(i, 0.569840) * (height - s.length), w: -s.slant, h: s.length, color: s.color, alpha: s.alpha, thick: s.width });
        }
    }
    return out;
}

/**
 * 遊戲裡此刻的樣子：冬、夜、雨可以同時發生。染色只取一種（夜＞雨＞冬），疊乘會暗到看不清；
 * 積雪、水窪、燈光照各自條件留著。雨雪粒子由天氣層（AmbientWeatherLayer，有上限、會動）畫，這裡不重畫固定的點與線。
 */
export function liveDistrictMood(
    moods: Readonly<Record<DistrictMoodId, DistrictMoodSpec>>,
    now: { winter: boolean; night: boolean; rain: boolean },
): DistrictMoodSpec | null {
    const tint = now.night ? moods.night.tint : now.rain ? moods.rain.tint : now.winter ? moods.winter.tint : null;
    if (!tint) return null;
    return {
        tint,
        caps: now.winter ? moods.winter.caps : undefined,
        puddles: now.rain ? moods.rain.puddles : undefined,
        glows: now.night ? moods.night.glows : undefined,
    };
}
