// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumSheenLogic — timing, shape and tint rules of the button sheen (pure, no engine import).
 *
 * One clock drives every button: the band position depends only on time and screen position.
 * The fragment shader resources/effects/ui-premium-sheen.effect mirrors sheenBandWeight and sheenTint.
 */

export interface PremiumSheenConfig {
    enabled: boolean;
    sweepSec: number;
    restSec: number;
    /** Tilt of the band from vertical, degrees; positive leans like "/". */
    angleDeg: number;
    /** Main band half width and full-strength half width, css px. */
    halfWidth: number;
    coreWidth: number;
    /** Thin trailing line on the right: center offset, half width, core (css px) and relative strength. */
    tailOffset: number;
    tailHalfWidth: number;
    tailCoreWidth: number;
    tailStrength: number;
    /** Peak brightening relative to the base color. */
    mainStrength: number;
    subStrength: number;
    frameStrength: number;
    /** Half width of the corner bevel glint, css px. */
    rimHalfWidth: number;
    /** Brightening never pushes a channel above this value (0..1). */
    ceiling: number;
    /** resources path of the corner bevel mask, without extension. Empty = no glint. */
    rimMask: string;
}

export const DEFAULT_PREMIUM_SHEEN: PremiumSheenConfig = {
    enabled: true,
    sweepSec: 1.2,
    restSec: 4.5,
    angleDeg: 15,
    halfWidth: 34,
    coreWidth: 9,
    tailOffset: 48,
    tailHalfWidth: 4,
    tailCoreWidth: 2,
    tailStrength: 0.7,
    mainStrength: 0.2,
    subStrength: 0.1,
    frameStrength: 0.16,
    rimHalfWidth: 18,
    ceiling: 0.97,
    rimMask: '',
};

/** Seconds since start → eased sweep position 0..1, or null while resting. */
export function sheenProgress(timeSec: number, config: PremiumSheenConfig): number | null {
    const period = config.sweepSec + config.restSec;
    if (!(config.sweepSec > 0) || !(timeSec >= 0)) return null;
    const local = timeSec % period;
    return local < config.sweepSec ? easeInOutCubic(local / config.sweepSec) : null;
}

export function easeInOutCubic(t: number): number {
    const x = Math.min(1, Math.max(0, t));
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Unit normal of the band in world space (y up). */
export function sheenAxis(angleDeg: number): [number, number] {
    const rad = angleDeg * Math.PI / 180;
    return [Math.cos(rad), -Math.sin(rad)];
}

/**
 * Band center along the axis for a sweep over a screen whose world rect starts at (0, 0).
 * The whole band, tail included, is off screen at both ends. Sizes are design units.
 */
export function sheenCenter(progress: number, width: number, height: number, config: PremiumSheenConfig, cssScale: number): number {
    const [x, y] = sheenAxis(config.angleDeg);
    const corners = [0, x * width, y * height, x * width + y * height];
    const from = Math.min(...corners) - (config.tailOffset + config.tailHalfWidth) / cssScale;
    const to = Math.max(...corners) + config.halfWidth / cssScale;
    return from + (to - from) * progress;
}

/** 1 inside the core, smooth falloff to 0 at halfWidth. */
export function sheenBandWeight(distance: number, halfWidth: number, coreWidth: number): number {
    const t = Math.min(1, Math.max(0, (Math.abs(distance) - coreWidth) / Math.max(0.001, halfWidth - coreWidth)));
    return 1 - t * t * (3 - 2 * t);
}

/** off = same material (keeps batching) without light; rim = the bevel glint overlay. */
export type PremiumSheenRole = 'main' | 'sub' | 'frame' | 'rim' | 'off';

/**
 * One shared material serves every role, so the role travels in the vertex color.
 * The shader ignores the rgb as a color; the values differ by one step only to be told apart.
 */
export function sheenTint(role: PremiumSheenRole): [number, number, number] {
    switch (role) {
        case 'main': return [255, 255, 255];
        case 'sub': return [255, 255, 254];
        case 'frame': return [255, 254, 255];
        case 'rim': return [255, 0, 255];
        default: return [254, 255, 255];
    }
}

/** null = this button kind never carries the sheen (tabs, walnut price plates). */
export function premiumButtonSheenRole(kind: string, state: string, held: boolean): PremiumSheenRole | null {
    if (kind !== 'primary' && kind !== 'secondary') return null;
    if (held || state === 'pressed' || state === 'disabled') return 'off';
    return kind === 'primary' ? 'main' : 'sub';
}
