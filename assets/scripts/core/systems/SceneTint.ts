/**
 * SceneTint — background and panel base-colour tint (draft, pure logic, no cc dependency).
 *
 * Inputs: time-of-day period (from life slot), province (current city), season, weather.
 * Each input contributes one TintParams entry; the entries are summed per field
 * and clamped to the limits in scene-tint.json. Only backgrounds and panel base
 * colours use this; portraits, numbers and button text never do.
 *
 * Weather: when the caller has no weather value, deriveTintWeather() picks one from
 * the existing battle season weights with a fixed hash of province + season + date.
 * Nothing is stored.
 *
 * Output: either a multiply + overlay pair, or a 4x4 colour matrix (saturation included).
 */
import tintData from '../../../resources/data/scene-tint.json';
import battleSeasonData from '../../../resources/data/battle-weather-season.json';
import {
    createSeededRng,
    hashWeatherSeed,
    validateBattleWeatherSeasonTable,
    type BattleWeatherSeasonTable,
} from './BattleWeatherRoll';

export type TintPeriod = 'dawn' | 'morning' | 'noon' | 'dusk' | 'night' | 'lateNight';
export type TintProvince = 'sili' | 'yu' | 'yan' | 'xu' | 'qing' | 'ji' | 'you' | 'bing' | 'liang' | 'jing' | 'yang' | 'yi' | 'jiao';
export type TintSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type TintWeather = 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog';

/** Pages that use the tint. Noble-style pages are never tinted. */
export type TintPage = 'sceneBackground' | 'panelBackground' | 'generalDetail' | 'shop' | 'gacha' | 'codex';

export interface TintParams {
    /** Warm (+) / cool (-) shift. */
    readonly temp: number;
    /** Brightness offset. Negative is darker. */
    readonly value: number;
    /** Saturation offset. */
    readonly sat: number;
    /** Overlay colour offset from neutral grey 128, per RGB channel. */
    readonly tint: readonly number[];
    /** Overlay opacity. */
    readonly strength: number;
}

interface TintRange {
    readonly min: number;
    readonly max: number;
}

interface TintLimits {
    readonly temp: TintRange;
    readonly value: TintRange;
    readonly sat: TintRange;
    readonly tint: TintRange;
    readonly strength: TintRange;
}

/** One row of scene-tint.json. Extra display fields are optional. */
export interface TintEntry extends TintParams {
    readonly label?: string;
    readonly name?: string;
    readonly note?: string;
}

export interface SceneTintData {
    readonly schema: string;
    readonly limits: TintLimits;
    readonly transitionSec: number;
    readonly period: Readonly<Record<TintPeriod, TintEntry>>;
    readonly province: Readonly<Record<TintProvince, TintEntry>>;
    readonly season: Readonly<Record<TintSeason, TintEntry>>;
    readonly weather: Readonly<Record<TintWeather, TintEntry>>;
    readonly battleWeatherToTint: Readonly<Record<string, string>>;
}

/** Loaded tint data. Type-checked by assignment, not by a cast. */
export const SCENE_TINT: SceneTintData = tintData;

/** Battle season table, validated once at load time. */
const BATTLE_SEASON_TABLE: BattleWeatherSeasonTable = validateBattleWeatherSeasonTable(battleSeasonData);

/** Season index (1..4, same as GameClock.currentSeason) to season id. */
export const SEASON_BY_INDEX: readonly TintSeason[] = ['spring', 'summer', 'autumn', 'winter'];

/** Life slot 1..7 to time-of-day period. Slot 4 (afternoon) uses noon as an estimate. */
const SLOT_PERIOD: readonly TintPeriod[] = ['dawn', 'morning', 'noon', 'noon', 'dusk', 'night', 'lateNight'];

const TINT_WEATHERS: readonly TintWeather[] = ['clear', 'cloudy', 'rain', 'snow', 'fog'];

/** Gain per unit of temp on the red and blue channels. */
const TEMP_GAIN = 0.15;

/** Luma weights used by the saturation matrix (Rec. 709). */
const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

/** Pages that never use the tint (noble-style screens). */
const EXCLUDED_PAGES: readonly TintPage[] = ['generalDetail', 'shop', 'gacha', 'codex'];

export interface TintRender {
    /** Per-channel multiply, 0..2 range. */
    readonly multiply: readonly [number, number, number];
    /** Overlay colour, 0..1 range. */
    readonly overlay: readonly [number, number, number];
    /** Overlay opacity, 0..1. */
    readonly overlayAlpha: number;
}

export interface TintContext {
    readonly period: TintPeriod;
    readonly province: TintProvince;
    readonly season: TintSeason;
    readonly weather: TintWeather;
}

function clampTo(v: number, range: TintRange): number {
    return Math.min(range.max, Math.max(range.min, v));
}

function channel(p: TintParams, i: number): number {
    return p.tint[i] ?? 0;
}

/** Sum several parameter sets field by field. No clamping. */
export function sumTintParams(parts: readonly TintParams[]): TintParams {
    const tint = [0, 1, 2].map((i) => parts.reduce((acc, p) => acc + channel(p, i), 0));
    return {
        temp: parts.reduce((acc, p) => acc + p.temp, 0),
        value: parts.reduce((acc, p) => acc + p.value, 0),
        sat: parts.reduce((acc, p) => acc + p.sat, 0),
        tint,
        strength: parts.reduce((acc, p) => acc + p.strength, 0),
    };
}

/** Clamp every field to the limits. */
export function clampTintParams(p: TintParams, limits: TintLimits): TintParams {
    return {
        temp: clampTo(p.temp, limits.temp),
        value: clampTo(p.value, limits.value),
        sat: clampTo(p.sat, limits.sat),
        tint: [0, 1, 2].map((i) => clampTo(channel(p, i), limits.tint)),
        strength: clampTo(p.strength, limits.strength),
    };
}

/** Resolve the final parameters for one context: sum the four parts, then clamp. */
export function resolveTintParams(ctx: TintContext, data: SceneTintData = SCENE_TINT): TintParams {
    const summed = sumTintParams([
        data.period[ctx.period],
        data.province[ctx.province],
        data.season[ctx.season],
        data.weather[ctx.weather],
    ]);
    return clampTintParams(summed, data.limits);
}

/** Map a life slot (1..7) to its time-of-day period. Out-of-range slots are clamped. */
export function periodOfLifeSlot(slot: number): TintPeriod {
    const i = Math.min(7, Math.max(1, Math.floor(slot))) - 1;
    return SLOT_PERIOD[i];
}

function isTintWeather(s: string): s is TintWeather {
    return TINT_WEATHERS.some((w) => w === s);
}

/**
 * Pick a weather when the game has none for this place. Uses the battle season
 * weights (weights of codes that map to the same tint are summed). The pick is
 * a fixed hash of province + season index + date key, so it never changes for
 * the same day and nothing is saved. Snow never comes out of this table.
 */
export function deriveTintWeather(
    input: { province: TintProvince; seasonIndex: number; dateKey: string },
    data: SceneTintData = SCENE_TINT,
    battleTable: BattleWeatherSeasonTable = BATTLE_SEASON_TABLE,
): TintWeather {
    const entry = battleTable.seasons[String(input.seasonIndex)];
    if (!entry) return 'clear';
    const buckets = new Map<TintWeather, number>();
    for (const [code, weight] of Object.entries(entry.weights)) {
        if (weight <= 0) continue;
        const mapped = data.battleWeatherToTint[code];
        const tint: TintWeather = mapped !== undefined && isTintWeather(mapped) ? mapped : 'clear';
        buckets.set(tint, (buckets.get(tint) ?? 0) + weight);
    }
    let total = 0;
    buckets.forEach((w) => { total += w; });
    if (total <= 0) return 'clear';
    const rng = createSeededRng(hashWeatherSeed(`${input.province}|${input.seasonIndex}|${input.dateKey}`));
    let pick = rng() * total;
    let last: TintWeather = 'clear';
    for (const [tint, w] of buckets) {
        last = tint;
        if (pick < w) return tint;
        pick -= w;
    }
    return last;
}

/** Whether a page uses the tint. Noble-style pages return false. */
export function tintAppliesTo(page: TintPage): boolean {
    return !EXCLUDED_PAGES.some((p) => p === page);
}

/** Linear interpolation between two parameter sets. t is clamped to 0..1. */
export function lerpTintParams(a: TintParams, b: TintParams, t: number): TintParams {
    const k = Math.min(1, Math.max(0, t));
    const mix = (x: number, y: number): number => x + (y - x) * k;
    return {
        temp: mix(a.temp, b.temp),
        value: mix(a.value, b.value),
        sat: mix(a.sat, b.sat),
        tint: [0, 1, 2].map((i) => mix(channel(a, i), channel(b, i))),
        strength: mix(a.strength, b.strength),
    };
}

export interface TintTransitionState {
    readonly from: TintParams;
    readonly to: TintParams;
    readonly startSec: number;
}

/** Start a transition when the location changes. */
export function startTintTransition(from: TintParams, to: TintParams, nowSec: number): TintTransitionState {
    return { from, to, startSec: nowSec };
}

/**
 * Sample a transition at nowSec. Default duration is transitionSec (0.6 s).
 * Returns the current parameters and whether the transition has finished.
 */
export function sampleTintTransition(
    state: TintTransitionState,
    nowSec: number,
    durationSec: number = SCENE_TINT.transitionSec,
): { params: TintParams; done: boolean } {
    const raw = durationSec <= 0 ? 1 : (nowSec - state.startSec) / durationSec;
    // Treat values within float noise of 1 as finished, so 0.6 s after start is exactly done.
    const k = raw >= 1 - 1e-9 ? 1 : Math.min(1, Math.max(0, raw));
    return { params: lerpTintParams(state.from, state.to, k), done: k === 1 };
}

/** Multiply + overlay form. Saturation is not included here; use toTintMatrix for that. */
export function toTintRender(p: TintParams): TintRender {
    const base = 1 + p.value;
    const warm = TEMP_GAIN * p.temp;
    const overlay = [0, 1, 2].map((i) => Math.min(255, Math.max(0, 128 + channel(p, i))) / 255);
    return {
        multiply: [base * (1 + warm), base, base * (1 - warm)],
        overlay: [overlay[0], overlay[1], overlay[2]],
        overlayAlpha: p.strength,
    };
}

/**
 * 4x4 colour matrix, row-major, for input [r, g, b, 1] in 0..1.
 * Order: saturation, then temp and value gain, then a blend toward the overlay colour by strength.
 */
export function toTintMatrix(p: TintParams): number[] {
    const s = 1 + p.sat;
    const base = 1 + p.value;
    const warm = TEMP_GAIN * p.temp;
    const gain = [base * (1 + warm), base, base * (1 - warm)];
    const overlay = [0, 1, 2].map((i) => Math.min(255, Math.max(0, 128 + channel(p, i))) / 255);
    const a = p.strength;
    const m: number[] = new Array<number>(16).fill(0);
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
            const sat = (i === j ? s : 0) + (1 - s) * LUMA[j];
            m[i * 4 + j] = (1 - a) * gain[i] * sat;
        }
        m[i * 4 + 3] = a * overlay[i];
    }
    m[15] = 1;
    return m;
}

/** Apply a matrix from toTintMatrix to one RGB colour (0..1). */
export function applyTintMatrix(m: readonly number[], rgb: readonly [number, number, number]): [number, number, number] {
    const row = (i: number): number => (m[i * 4] ?? 0) * rgb[0] + (m[i * 4 + 1] ?? 0) * rgb[1] + (m[i * 4 + 2] ?? 0) * rgb[2] + (m[i * 4 + 3] ?? 0);
    return [row(0), row(1), row(2)];
}
