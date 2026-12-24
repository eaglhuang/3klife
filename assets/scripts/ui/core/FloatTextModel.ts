/**
 * FloatTextModel — pure logic for the shared floating-number text (no cc dependency).
 *
 * Feature screens (academy, life, mini games, battle) describe a float as data:
 *   number + optional translation key with args + color role + origin point.
 * They never build the sentence by string concatenation.
 * FloatTextPlayer (Cocos) draws whatever this module plans.
 */
import { ACADEMY_DECK_PALETTE, ACADEMY_PARCHMENT_PALETTE } from './AcademyUiTheme';

export type FloatColorRole = 'gain' | 'loss' | 'info' | 'critical';

export const FLOAT_COLOR_ROLES: readonly FloatColorRole[] = ['gain', 'loss', 'info', 'critical'];

/** Hex per role, taken from existing theme palettes (no orange anywhere). */
export const FLOAT_ROLE_HEX: Readonly<Record<FloatColorRole, string>> = {
    gain: ACADEMY_PARCHMENT_PALETTE.jadeGreen,
    loss: ACADEMY_PARCHMENT_PALETTE.sealRed,
    info: ACADEMY_DECK_PALETTE.textMuted,
    critical: ACADEMY_DECK_PALETTE.goldPale,
};

/** Rise and fade timing; same numbers as MissionDetailScreen.playIntelGain. */
export const FLOAT_TEXT_MOTION = {
    rise: 60,
    duration: 1.2,
    fadeStart: 0.7,
    fadeDuration: 0.5,
    fontSize: 34,
} as const;

/** Stacking rules: same-spot radius, line step, merge window (seconds), live cap. */
export const FLOAT_STACK = {
    sameSpotRadius: 24,
    lineStep: 38,
    mergeWindow: 0.4,
    maxActive: 6,
} as const;

/** Label box width = estimated text width × this factor, so shrink has room. */
export const FLOAT_BOX_FACTOR = 1.5;

/** Universal English text that needs no translation key. */
export const FLOAT_UNIVERSAL = {
    max: 'MAX',
    lv: (level: number): string => `Lv ${Math.trunc(level)}`,
} as const;

export interface FloatPoint {
    readonly x: number;
    readonly y: number;
}

/** Translation key; the formatted number is always passed as {0}, `args` follow as {1}, {2}… */
export interface FloatLabel {
    readonly key: string;
    readonly args?: readonly string[];
}

/** Same shape as I18nSystem.t(key, ...args). */
export type FloatTranslate = (key: string, ...args: string[]) => string;

export interface FloatTextRequest {
    readonly value: number;
    readonly role?: string;
    readonly label?: FloatLabel;
    /** Universal English only ('MAX', 'Lv 5'); used when there is no label. */
    readonly literal?: string;
    readonly origin: FloatPoint;
    /** Seconds on the caller's clock. */
    readonly at: number;
}

export interface ActiveFloat {
    readonly id: number;
    readonly value: number;
    readonly role: FloatColorRole;
    readonly label?: FloatLabel;
    readonly literal?: string;
    readonly origin: FloatPoint;
    readonly startAt: number;
    /** Vertical stack index at this origin. */
    readonly slot: number;
}

export interface FloatPlan {
    /** Live items after pruning expired ones, merging and capping. */
    readonly active: readonly ActiveFloat[];
    /** The new or merged item that must be drawn now. */
    readonly spawned: ActiveFloat;
    readonly merged: boolean;
    /** Items dropped by the cap this call. */
    readonly evicted: readonly ActiveFloat[];
}

export interface FloatFrame {
    /** Upward offset in px. */
    readonly dy: number;
    /** 0..1 */
    readonly alpha: number;
    readonly done: boolean;
}

/** "+12", "-3", "0". Values round to whole numbers. */
export function formatFloatValue(value: number): string {
    if (!Number.isFinite(value)) throw new RangeError('floating text value must be finite');
    const n = Math.round(value);
    if (n > 0) return `+${n}`;
    if (n < 0) return `-${Math.abs(n)}`;
    return '0';
}

function isFloatColorRole(role: string): role is FloatColorRole {
    return FLOAT_COLOR_ROLES.some((r) => r === role);
}

/** Explicit role wins; otherwise positive = gain, negative = loss, zero = info. */
export function resolveFloatRole(role: string | undefined, value: number): FloatColorRole {
    if (role !== undefined && isFloatColorRole(role)) return role;
    if (value > 0) return 'gain';
    if (value < 0) return 'loss';
    return 'info';
}

/** The visible text. A label goes through the translator; otherwise the literal or the number. */
export function buildFloatText(
    item: { readonly value: number; readonly label?: FloatLabel; readonly literal?: string },
    translate: FloatTranslate,
): string {
    const amount = formatFloatValue(item.value);
    if (item.label !== undefined) return translate(item.label.key, amount, ...(item.label.args ?? []));
    return item.literal ?? amount;
}

/** Rise and fade at `elapsed` seconds after spawn. */
export function floatFrame(elapsed: number): FloatFrame {
    const t = Math.max(0, elapsed);
    const p = Math.min(1, t / FLOAT_TEXT_MOTION.duration);
    const eased = 1 - (1 - p) * (1 - p);
    const alpha = t <= FLOAT_TEXT_MOTION.fadeStart
        ? 1
        : Math.max(0, 1 - (t - FLOAT_TEXT_MOTION.fadeStart) / FLOAT_TEXT_MOTION.fadeDuration);
    return { dy: FLOAT_TEXT_MOTION.rise * eased, alpha, done: t >= FLOAT_TEXT_MOTION.duration };
}

/** Rough text width in px: CJK and fullwidth count 1 em, others 0.6 em, then × FLOAT_BOX_FACTOR. */
export function estimateFloatWidth(text: string, fontSize: number): number {
    let em = 0;
    for (let i = 0; i < text.length; i++) {
        em += text.charCodeAt(i) >= 0x2e80 ? 1 : 0.6;
    }
    return em * fontSize * FLOAT_BOX_FACTOR;
}

function distance(a: FloatPoint, b: FloatPoint): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function sameArgs(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((v, i) => v === b[i]);
}

function sameLabel(a: FloatLabel | undefined, b: FloatLabel | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.key === b.key && sameArgs(a.args ?? [], b.args ?? []);
}

/**
 * Pure reducer: prune expired items, merge into a fresh same-spot item with the same
 * label and role, otherwise stack in the lowest free slot at that spot, then cap the count
 * by dropping the oldest.
 */
export function planFloatText(active: readonly ActiveFloat[], req: FloatTextRequest, now: number): FloatPlan {
    const live = active.filter((f) => !floatFrame(now - f.startAt).done);
    const role = resolveFloatRole(req.role, req.value);
    const near = live.filter((f) => distance(f.origin, req.origin) <= FLOAT_STACK.sameSpotRadius);

    const mergeTarget = near.find((f) =>
        now - f.startAt <= FLOAT_STACK.mergeWindow
        && f.role === role
        && f.literal === req.literal
        && sameLabel(f.label, req.label));
    if (mergeTarget !== undefined) {
        const merged: ActiveFloat = { ...mergeTarget, value: mergeTarget.value + req.value, startAt: now };
        return {
            active: live.map((f) => (f.id === mergeTarget.id ? merged : f)),
            spawned: merged,
            merged: true,
            evicted: [],
        };
    }

    const taken = new Set(near.map((f) => f.slot));
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    const id = live.reduce((max, f) => Math.max(max, f.id), 0) + 1;
    const created: ActiveFloat = {
        id,
        value: req.value,
        role,
        label: req.label,
        literal: req.literal,
        origin: req.origin,
        startAt: now,
        slot,
    };
    const next = [...live, created];
    const overflow = Math.max(0, next.length - FLOAT_STACK.maxActive);
    const evicted = next
        .filter((f) => f.id !== created.id)
        .sort((a, b) => a.startAt - b.startAt)
        .slice(0, overflow);
    const evictedIds = new Set(evicted.map((f) => f.id));
    return {
        active: next.filter((f) => !evictedIds.has(f.id)),
        spawned: created,
        merged: false,
        evicted,
    };
}
