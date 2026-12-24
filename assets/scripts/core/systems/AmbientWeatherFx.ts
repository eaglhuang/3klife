// @spec-source -> lobby weather particles (2026-12-24)
/**
 * AmbientWeatherFx - data and stepping for screen-only weather visuals (pure logic, no cc).
 *
 * Six visuals: rain, snow, fog, sakura, maple, lightning. Used by the lobby hall and
 * reusable by other screens (patrol). Coordinates are centre-origin, y up.
 * Battle weather keeps its own module (BattleWeatherFx) and config.
 */
import weatherData from '../../../resources/data/hall-map/hall-weather.json';
import { createSeededRng, hashWeatherSeed } from './BattleWeatherRoll';
import type { HallWeather } from './HallWeather';

export type AmbientParticleKind = 'rain' | 'snow' | 'fog' | 'sakura' | 'maple';
export type AmbientKind = AmbientParticleKind | 'lightning';
/** full: desktop. lite: mobile. weak: weak phone or slow frames. */
export type AmbientTier = 'full' | 'lite' | 'weak';
export type AmbientForced = AmbientKind | 'clear' | 'cloudy' | 'off';

export interface AmbientRange {
    readonly min: number;
    readonly max: number;
}

export interface AmbientStyle {
    readonly count: { readonly desktop: number; readonly mobile: number };
    readonly color: string;
    /** 0..1 */
    readonly alpha: AmbientRange;
    /** Rain: streak length. Fog: bank width. Others: radius. */
    readonly size: AmbientRange;
    /** Pixels per second; positive vy falls. */
    readonly vx: AmbientRange;
    readonly vy: AmbientRange;
    /** Rain streak thickness. */
    readonly lineWidth?: number;
    readonly swayPx: number;
    readonly swayPeriodSec: number;
    /** Tumble speed in radians per second. */
    readonly spin: number;
}

export interface AmbientLightningStyle {
    readonly color: string;
    readonly alpha: number;
    readonly intervalSec: AmbientRange;
    readonly durationSec: number;
}

/** Dark edge that keeps pale particles readable on a bright background. */
export interface AmbientOutlineStyle {
    readonly color: string;
    /** Fraction of the particle's own alpha. */
    readonly alphaScale: number;
    /** Visible edge width in design units. */
    readonly width: number;
}

export interface AmbientConfig {
    /** Season key (1..4) to the particle shown on clear or cloudy days. */
    readonly dryDay: Readonly<Record<string, string>>;
    readonly storm: { readonly seasons: readonly number[]; readonly chance: number };
    readonly maxParticles: { readonly desktop: number; readonly mobile: number };
    readonly weakCountScale: number;
    readonly reduceMotion: { readonly countScale: number; readonly speedScale: number; readonly flashScale: number };
    readonly kinds: Readonly<Record<AmbientParticleKind, AmbientStyle>>;
    readonly outline: AmbientOutlineStyle;
    readonly lightning: AmbientLightningStyle;
}

export const AMBIENT_CONFIG: AmbientConfig = weatherData.effects;

/** Lightning never strikes more often than this, whatever the data says. */
export const LIGHTNING_MIN_INTERVAL_SEC = 8;

const PARTICLE_KINDS: readonly AmbientParticleKind[] = ['rain', 'snow', 'fog', 'sakura', 'maple'];
const FORCED: readonly AmbientForced[] = ['rain', 'snow', 'fog', 'sakura', 'maple', 'lightning', 'clear', 'cloudy', 'off'];

/** QA switch: `?weather=rain` (also snow, fog, sakura, maple, lightning, clear, cloudy, off; sunny = clear). */
export function parseForcedWeather(search: string | null | undefined): AmbientForced | null {
    const match = /[?&]weather=([a-z]+)/.exec(search ?? '');
    const name = match?.[1] === 'sunny' ? 'clear' : match?.[1];
    return FORCED.find((f) => f === name) ?? null;
}

export interface AmbientPlan {
    /** Weather used by sunbeams and other sky layers. */
    readonly sky: HallWeather;
    readonly effects: readonly AmbientKind[];
}

function skyOfForced(forced: AmbientForced): HallWeather {
    if (forced === 'rain' || forced === 'lightning') return 'rain';
    if (forced === 'snow' || forced === 'fog' || forced === 'cloudy') return forced;
    return 'clear';
}

/** Pick the visuals for today from the weather and season; a forced value wins. */
export function resolveAmbientPlan(
    input: { weather: HallWeather; seasonIndex: number; dateKey: string; forced?: AmbientForced | null },
    config: AmbientConfig = AMBIENT_CONFIG,
): AmbientPlan {
    const forced = input.forced ?? null;
    if (forced === 'off') return { sky: input.weather, effects: [] };
    if (forced) {
        const sky = skyOfForced(forced);
        if (forced === 'clear' || forced === 'cloudy') return { sky, effects: [] };
        return { sky, effects: forced === 'lightning' ? ['rain', 'lightning'] : [forced] };
    }
    const sky = input.weather;
    if (sky === 'rain') {
        const roll = createSeededRng(hashWeatherSeed(`storm|${input.seasonIndex}|${input.dateKey}`))();
        const storm = config.storm.seasons.indexOf(input.seasonIndex) >= 0 && roll < config.storm.chance;
        return { sky, effects: storm ? ['rain', 'lightning'] : ['rain'] };
    }
    if (sky === 'snow' || sky === 'fog') return { sky, effects: [sky] };
    const dry = PARTICLE_KINDS.find((k) => k === config.dryDay[String(input.seasonIndex)]);
    return { sky, effects: dry ? [dry] : [] };
}

/** Particle count after the device tier, reduce-motion and the hard cap. */
export function ambientParticleCount(
    kind: AmbientParticleKind,
    tier: AmbientTier,
    reduceMotion: boolean,
    config: AmbientConfig = AMBIENT_CONFIG,
): number {
    const device = tier === 'full' ? 'desktop' : 'mobile';
    let count = config.kinds[kind].count[device];
    if (tier === 'weak') count *= config.weakCountScale;
    if (reduceMotion) count *= config.reduceMotion.countScale;
    return Math.max(0, Math.min(config.maxParticles[device], Math.round(count)));
}

export interface AmbientParticle {
    x: number;
    y: number;
    size: number;
    vx: number;
    vy: number;
    /** Depth layer 0..2 (size and alpha): the view draws each layer in one batch. */
    tone: number;
    /** Seconds, drives sway and tumble. */
    phase: number;
    /** Initial rotation in radians. */
    angle: number;
}

const lerp = (r: AmbientRange, u: number): number => r.min + (r.max - r.min) * u;

export function spawnAmbientParticles(style: AmbientStyle, count: number, width: number, height: number, seed: number): AmbientParticle[] {
    const rng = createSeededRng(seed);
    const out: AmbientParticle[] = [];
    for (let i = 0; i < count; i++) {
        // Three depth layers: far (small, faint), middle, near (large, strong).
        const tone = i % 3;
        out.push({
            x: (rng() - 0.5) * width,
            y: (rng() - 0.5) * height,
            size: lerp(style.size, (tone + rng()) / 3),
            vx: lerp(style.vx, rng()),
            vy: lerp(style.vy, rng()),
            tone,
            phase: rng() * 10,
            angle: rng() * Math.PI * 2,
        });
    }
    return out;
}

function wrap(v: number, half: number): number {
    const span = half * 2;
    if (v > half) return v - span;
    return v < -half ? v + span : v;
}

/** Move in place; particles leaving one side come back on the other, so the count never changes. */
export function stepAmbientParticles(particles: AmbientParticle[], width: number, height: number, dt: number, speedScale = 1): void {
    for (const p of particles) {
        p.x = wrap(p.x + p.vx * speedScale * dt, width / 2 + p.size);
        p.y = wrap(p.y - p.vy * speedScale * dt, height / 2 + p.size);
        p.phase += dt * speedScale;
    }
}

export function ambientSwayX(style: AmbientStyle, p: Readonly<AmbientParticle>): number {
    const period = style.swayPeriodSec > 0 ? style.swayPeriodSec : 1;
    return Math.sin((p.phase / period) * Math.PI * 2) * style.swayPx;
}

/** Alpha (0..255) of a tone batch. */
export function ambientToneAlpha(style: AmbientStyle, tone: number): number {
    return Math.round(lerp(style.alpha, tone / 2) * 255);
}

/** Outlines at radius 1 as x0,y0,x1,y1...; petals have a notched tip, maple has five lobes. */
export const SNOW_OUTLINE: readonly number[] = [1, 0, 0.5, 0.87, -0.5, 0.87, -1, 0, -0.5, -0.87, 0.5, -0.87];
export const SAKURA_OUTLINE: readonly number[] = [0, -1, 0.6, -0.4, 0.66, 0.35, 0.3, 0.98, 0, 0.66, -0.3, 0.98, -0.66, 0.35, -0.6, -0.4];
export const MAPLE_OUTLINE: readonly number[] = [
    0, 1.1, 0.22, 0.55, 0.55, 0.72, 0.45, 0.22, 1.05, 0.3, 0.72, -0.08, 0.9, -0.34, 0.35, -0.3, 0.42, -0.68, 0.07, -0.45,
    0.07, -1.05, -0.07, -1.05, -0.07, -0.45, -0.42, -0.68, -0.35, -0.3, -0.9, -0.34, -0.72, -0.08, -1.05, 0.3, -0.45, 0.22,
    -0.55, 0.72, -0.22, 0.55,
];

/**
 * Rotate, flip and place an outline. `squash` (0..1) fakes a 3D tumble.
 * Writes into `out` so the view allocates nothing per particle.
 */
export function placeOutline(
    outline: readonly number[],
    x: number,
    y: number,
    radius: number,
    angle: number,
    squash: number,
    out: number[],
): number[] {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    out.length = outline.length;
    for (let i = 0; i < outline.length; i += 2) {
        const px = outline[i] * radius * squash;
        const py = outline[i + 1] * radius;
        out[i] = x + px * cos - py * sin;
        out[i + 1] = y + px * sin + py * cos;
    }
    return out;
}

export interface LightningState {
    readonly rng: () => number;
    wait: number;
    elapsed: number;
    active: boolean;
    /** Bolt polyline of the current strike as x0,y0,x1,y1... */
    bolt: number[];
}

function lightningWait(style: AmbientLightningStyle, u: number): number {
    return Math.max(LIGHTNING_MIN_INTERVAL_SEC, lerp(style.intervalSec, u));
}

export function createLightning(style: AmbientLightningStyle, seed: number): LightningState {
    const rng = createSeededRng(seed);
    // The first strike comes sooner so the storm reads at once.
    return { rng, wait: lightningWait(style, rng()) / 4, elapsed: 0, active: false, bolt: [] };
}

function buildBolt(rng: () => number, width: number, height: number): number[] {
    let x = (rng() - 0.5) * width * 0.7;
    let y = height / 2;
    const out = [x, y];
    const segments = 7;
    for (let i = 0; i < segments; i++) {
        x += (rng() - 0.5) * width * 0.08;
        y -= (height * 0.55) / segments;
        out.push(x, y);
    }
    return out;
}

/** Brightness 0..1: one large flash followed by a smaller return flash. */
export function lightningEnvelope(u: number): number {
    const tri = (a: number, b: number): number => {
        if (u <= a || u >= b) return 0;
        const mid = (a + b) / 2;
        return u < mid ? (u - a) / (mid - a) : (b - u) / (b - mid);
    };
    return Math.max(tri(0, 0.42), 0.55 * tri(0.5, 0.85));
}

/** Advance and return the brightness 0..1 (0 while waiting). */
export function stepLightning(state: LightningState, style: AmbientLightningStyle, width: number, height: number, dt: number): number {
    let step = dt;
    if (!state.active) {
        state.wait -= dt;
        if (state.wait > 0) return 0;
        state.active = true;
        state.elapsed = 0;
        state.bolt = buildBolt(state.rng, width, height);
        // The strike starts on this frame, however long the frame was.
        step = 0;
    }
    state.elapsed += step;
    if (state.elapsed >= style.durationSec) {
        state.active = false;
        state.wait = lightningWait(style, state.rng());
        return 0;
    }
    // Offset by a tenth so the first drawn frame is already lit.
    return lightningEnvelope(0.1 + (state.elapsed / style.durationSec) * 0.9);
}
