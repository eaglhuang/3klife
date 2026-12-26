// @spec-source -> lobby weather and sunbeams (2026-12-24)
/**
 * HallWeather - on-screen lobby weather and sunbeam geometry (pure logic, no cc).
 *
 * Weather is a fixed hash of province + season + date, nothing is saved.
 * It is for visuals only: battle weather keeps its own table and roll (BattleWeatherRoll).
 */
import weatherData from '../../../resources/data/hall-map/hall-weather.json';
import { createSeededRng, hashWeatherSeed } from './BattleWeatherRoll';
import type { TintProvince, TintWeather } from './SceneTint';

export type HallWeather = TintWeather;

export interface HallWeatherConfig {
    readonly defaultProvince: string;
    /** Provinces where the snow weight is added to cloudy instead. */
    readonly noSnowProvinces: readonly string[];
    readonly seasons: Readonly<Record<string, Readonly<Partial<Record<HallWeather, number>>>>>;
}

export const HALL_WEATHER_CONFIG: HallWeatherConfig = weatherData;

const PROVINCES: readonly TintProvince[] = ['sili', 'yu', 'yan', 'xu', 'qing', 'ji', 'you', 'bing', 'liang', 'jing', 'yang', 'yi', 'jiao'];
const WEATHERS: readonly HallWeather[] = ['clear', 'cloudy', 'rain', 'snow', 'fog'];

/** Province of the player's home city (GameSession.playerHallMapSeat); unknown ids fall back. */
export function hallWeatherProvince(seatId: string | null | undefined, config: HallWeatherConfig = HALL_WEATHER_CONFIG): TintProvince {
    return PROVINCES.find((p) => p === seatId) ?? PROVINCES.find((p) => p === config.defaultProvince) ?? 'jing';
}

/** Local calendar day, for example 2026-12-24. */
export function hallWeatherDateKey(date: Date): string {
    const two = (n: number): string => (n < 10 ? `0${n}` : String(n));
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function deriveHallWeather(
    input: { province: TintProvince; seasonIndex: number; dateKey: string },
    config: HallWeatherConfig = HALL_WEATHER_CONFIG,
): HallWeather {
    const weights = config.seasons[String(input.seasonIndex)];
    if (!weights) return 'clear';
    const noSnow = config.noSnowProvinces.indexOf(input.province) >= 0;
    const weightOf = (w: HallWeather): number => {
        if (noSnow && w === 'snow') return 0;
        const own = weights[w] ?? 0;
        return noSnow && w === 'cloudy' ? own + (weights.snow ?? 0) : own;
    };
    const total = WEATHERS.reduce((sum, w) => sum + weightOf(w), 0);
    if (total <= 0) return 'clear';
    let pick = createSeededRng(hashWeatherSeed(`hall|${input.province}|${input.seasonIndex}|${input.dateKey}`))() * total;
    for (const w of WEATHERS) {
        pick -= weightOf(w);
        if (pick < 0) return w;
    }
    return 'clear';
}

export type SunBeamTier = 'full' | 'lite' | 'off';

export interface SunBeamDevice {
    readonly isMobile: boolean;
    /** navigator.deviceMemory when the platform reports it. */
    readonly memoryGb?: number;
    /** navigator.hardwareConcurrency when the platform reports it. */
    readonly cores?: number;
}

/** Desktop: full. Mobile: lite. Weak mobile (3 GB or 4 cores and below): off. */
export function sunBeamDeviceTier(device: SunBeamDevice): SunBeamTier {
    if (!device.isMobile) return 'full';
    const weak = (device.memoryGb !== undefined && device.memoryGb <= 3)
        || (device.cores !== undefined && device.cores <= 4);
    return weak ? 'off' : 'lite';
}

/** Beams only show on a clear day with reduce-motion off. */
export function sunBeamTier(input: {
    weather: HallWeather;
    daypart: 'day' | 'night';
    reduceMotion: boolean;
    deviceTier: SunBeamTier;
}): SunBeamTier {
    if (input.weather !== 'clear' || input.daypart !== 'day' || input.reduceMotion) return 'off';
    return input.deviceTier;
}

export const SUN_BEAM_WARMUP_SEC = 2;
export const SUN_BEAM_SAMPLE_SEC = 3;
export const SUN_BEAM_SLOW_FRAME_SEC = 1 / 40;

export interface FrameGuard {
    readonly warmupSec: number;
    readonly sampleSec: number;
    readonly frames: number;
    /** Latched: once slow, stays slow. */
    readonly slow: boolean;
}

export const NEW_FRAME_GUARD: FrameGuard = { warmupSec: 0, sampleSec: 0, frames: 0, slow: false };

/** Average the frame time over 3 s windows (after a warm-up); long stalls are capped. */
export function stepFrameGuard(guard: FrameGuard, dt: number): FrameGuard {
    if (guard.slow) return guard;
    const step = Math.min(dt, 0.25);
    if (guard.warmupSec < SUN_BEAM_WARMUP_SEC) return { ...guard, warmupSec: guard.warmupSec + step };
    const sampleSec = guard.sampleSec + step;
    const frames = guard.frames + 1;
    if (sampleSec < SUN_BEAM_SAMPLE_SEC) return { ...guard, sampleSec, frames };
    return { ...guard, sampleSec: 0, frames: 0, slow: sampleSec / frames > SUN_BEAM_SLOW_FRAME_SEC };
}

export interface SunBeamQuad {
    /** Beams are split into two groups that breathe out of phase. */
    readonly group: 0 | 1;
    /** Four corners x0,y0 .. x3,y3 in centre-origin, y-up coordinates. */
    readonly points: readonly number[];
    /** 0..255 */
    readonly alpha: number;
}

interface BeamShape {
    /** Start x as a fraction of the width, from the centre. */
    readonly x: number;
    /** Top width as a fraction of the screen width; the bottom is three times wider. */
    readonly width: number;
    readonly strength: number;
}

const BEAMS: readonly BeamShape[] = [
    { x: -0.42, width: 0.035, strength: 1 },
    { x: -0.27, width: 0.020, strength: 0.7 },
    { x: -0.15, width: 0.045, strength: 0.85 },
    { x: -0.01, width: 0.018, strength: 0.6 },
    { x: 0.10, width: 0.028, strength: 0.5 },
];

/** Horizontal run per unit of fall (light coming down towards the lower right). */
const SLANT = 0.5;
const SEGMENTS = 8;
/** Alpha of one layer at the top; stacked layers give the soft core. */
const LAYER_ALPHA = 16;

/** Soft beams: nested widths soften the sides, segments fade out towards the floor. */
export function buildSunBeams(width: number, height: number, tier: SunBeamTier): SunBeamQuad[] {
    if (tier === 'off' || width <= 0 || height <= 0) return [];
    const beams = tier === 'full' ? BEAMS : BEAMS.slice(0, 3);
    const layers = tier === 'full' ? [1, 0.66, 0.34] : [1, 0.5];
    const top = height / 2;
    const fall = height * 0.95;
    const out: SunBeamQuad[] = [];
    beams.forEach((beam, i) => {
        const half = (beam.width * width) / 2;
        for (const layer of layers) {
            for (let s = 0; s < SEGMENTS; s++) {
                const t0 = s / SEGMENTS;
                const t1 = (s + 1) / SEGMENTS;
                const x0 = beam.x * width + fall * t0 * SLANT;
                const x1 = beam.x * width + fall * t1 * SLANT;
                const w0 = half * layer * (1 + 2 * t0);
                const w1 = half * layer * (1 + 2 * t1);
                const alpha = Math.round(LAYER_ALPHA * beam.strength * (1 - (t0 + t1) / 2));
                out.push({
                    group: i % 2 === 0 ? 0 : 1,
                    points: [x0 - w0, top - fall * t0, x0 + w0, top - fall * t0, x1 + w1, top - fall * t1, x1 - w1, top - fall * t1],
                    alpha,
                });
            }
        }
    });
    return out;
}

/** Opacity (0..255) of one beam group at time t: a slow breath between 70% and 100%. */
export function sunBeamBreath(timeSec: number, group: 0 | 1): number {
    const wave = Math.sin((timeSec / 7) * Math.PI * 2 + group * Math.PI);
    return Math.round(255 * (0.85 + 0.15 * wave));
}
