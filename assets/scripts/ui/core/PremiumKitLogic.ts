// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumKitLogic — state and sizing rules of the premium UI kit (pure, no engine import).
 *
 * Every texture path, border, color and state mapping lives in
 * resources/ui-spec/skins/premium-kit-default.json (a UISkinManifest plus a `kit` section),
 * so replacing the placeholder art only touches that file.
 */
import type { PremiumSheenConfig } from './PremiumSheenLogic';
import type { UISkinManifest } from './UISpecTypes';
import type { MaterialTable } from './MaterialPlateLogic';

export const PREMIUM_KIT_SKIN_PATH = 'ui-spec/skins/premium-kit-default';

export type PremiumButtonKind = 'primary' | 'secondary' | 'tab' | 'price' | 'square';
export type PremiumButtonState = 'normal' | 'pressed' | 'disabled' | 'selected';

export interface PremiumButtonSpec {
    skin: string;
    /** Source texture size [w, h] in pixels. */
    texture: [number, number];
    cssSize: [number, number];
    /** Text area inset [left, top, right, bottom] in texture pixels. */
    textInset: [number, number, number, number];
    /** false = keep the texture aspect ratio (no nine-slice stretch). */
    stretch: boolean;
    labels: Record<PremiumButtonState, string>;
}

export interface PremiumProgressSpec {
    track: string;
    /** One fill texture, tinted per ability. */
    fill: string;
    /** Track texture size [w, h] in pixels. */
    texture: [number, number];
    /** Fill texture size [w, h] in pixels. */
    fillTexture: [number, number];
    cssSize: [number, number];
    /** Fill area inset [left, top, right, bottom] inside the track, in texture pixels. */
    fillInset: [number, number, number, number];
    /** Named tint colors (hex) for the fill; a component may also pass its own color. */
    tints: Record<string, string>;
    label: string;
}

export type PremiumPlaceholderMode = 'fill' | 'ring';

/** Code placeholder used when a slot has no texture path. Colors are design tokens as hex. */
export interface PremiumPlaceholderSpec {
    base: string;
    mode?: PremiumPlaceholderMode;
    /** Corner radius in texture pixels. */
    radius?: number;
    /** Lit top edge and shaded bottom edge height in texture pixels (fill mode). */
    edge?: number;
    /** Metal ring thickness in texture pixels (ring mode). */
    ringWidth?: number;
}

/** Decorative seal or emblem. Carries no touch area: it blocks input underneath instead of firing clicks. */
export interface PremiumSealSpec {
    skin: string;
    /** Source texture size [w, h] in pixels. */
    texture: [number, number];
    cssSize: [number, number];
    /** Optional short glyph style slot. */
    label: string;
}

/** Display title plate with a single line of text that shrinks to a minimum css size, then wraps. */
export interface PremiumPlaqueSpec {
    skin: string;
    texture: [number, number];
    cssSize: [number, number];
    /** Text area inset [left, top, right, bottom] in texture pixels. */
    textInset: [number, number, number, number];
    minFontCssPx: number;
    label: string;
}

/** Visual style of a component. 'premium' is the default gold-and-lacquer look; 'glass' is the translucent blue look. */
export type PremiumStyle = 'premium' | 'glass';

/** Unknown or missing names fall back to 'premium'. */
export function normalizePremiumStyle(value: string | undefined): PremiumStyle {
    return value === 'glass' ? 'glass' : 'premium';
}

/** A translucent plate painted in code (no texture): tinted fill plus a thin bright edge. */
export interface PremiumGlassPlateSpec {
    /** Texture size [w, h] in pixels; the painted plate is generated at this size. */
    texture: [number, number];
    /** Nine-slice border [top, right, bottom, left] in texture pixels. */
    border: [number, number, number, number];
    /** Fill color (hex) and its alpha 0..1. */
    fill: string;
    fillAlpha: number;
    /** Edge color (hex) and its alpha 0..1. */
    edge: string;
    edgeAlpha: number;
    /** Edge thickness in texture pixels. */
    edgeWidth: number;
    radius: number;
}

export interface PremiumGlassSpec {
    /** Backing of a panel (for example a row of officers). */
    panel: PremiumGlassPlateSpec;
    /** Secondary button in the glass style. */
    secondary: PremiumGlassPlateSpec;
    /** Fill alpha multipliers per state (clamped to 1). */
    pressedAlphaScale: number;
    disabledAlphaScale: number;
}

export interface PremiumKitSpec {
    minTouchCssPx: number;
    minFontCssPx: number;
    /** Width reserve for longer translations when the kit picks the width itself. */
    textReserve: number;
    texturePxPerCssPx: number;
    /** Swappable materials, see MaterialPlateLogic. */
    materials?: MaterialTable;
    buttons: Record<PremiumButtonKind, PremiumButtonSpec>;
    progress: PremiumProgressSpec;
    frames: Record<string, { skin: string; texture: [number, number] }>;
    placeholders: Record<string, PremiumPlaceholderSpec>;
    seal: PremiumSealSpec;
    plaque: PremiumPlaqueSpec;
    /** Translucent 'glass' style values (panel backing and secondary button). */
    glass: PremiumGlassSpec;
    /** resources path of the one shared sheen material. Empty = none. */
    sharedMaterial: string;
    /** Omitted fields fall back to DEFAULT_PREMIUM_SHEEN. */
    sheen?: Partial<PremiumSheenConfig>;
}

export interface PremiumKitManifest extends UISkinManifest {
    kit: PremiumKitSpec;
}

export function isPremiumKitManifest(value: unknown): value is PremiumKitManifest {
    if (typeof value !== 'object' || value === null || !('slots' in value) || !('kit' in value)) return false;
    const kit = value.kit;
    return typeof kit === 'object' && kit !== null && 'buttons' in kit && 'progress' in kit && 'frames' in kit && 'placeholders' in kit
        && 'seal' in kit && 'plaque' in kit && 'glass' in kit;
}

export function pickPremiumState(flags: { disabled: boolean; pressed: boolean; selected: boolean }): PremiumButtonState {
    if (flags.disabled) return 'disabled';
    if (flags.pressed) return 'pressed';
    return flags.selected ? 'selected' : 'normal';
}

/** Generous single-line width estimate: full-width glyphs 1em, others narrower. */
export function estimateTextWidth(text: string, fontSize: number): number {
    let em = 0;
    for (const ch of Array.from(text)) {
        if ((ch.codePointAt(0) ?? 0) >= 0x2e80) em += 1;
        else if (ch === ' ') em += 0.3;
        else em += /[A-Z0-9mw%@]/.test(ch) ? 0.68 : 0.55;
    }
    return em * fontSize;
}

export interface PremiumTextFit {
    fontSize: number;
    /** The text does not fit at the minimum size; the host should wrap. */
    wrap: boolean;
}

/** Shrink to the box width, never below minFontSize. All sizes are design units. */
export function fitPremiumText(text: string, boxWidth: number, fontSize: number, minFontSize: number): PremiumTextFit {
    const start = Math.max(fontSize, minFontSize);
    const unit = estimateTextWidth(text, 1);
    if (unit * start <= boxWidth) return { fontSize: start, wrap: false };
    const fitted = Math.floor(boxWidth / unit);
    if (fitted >= minFontSize) return { fontSize: fitted, wrap: false };
    return { fontSize: minFontSize, wrap: true };
}

export interface PremiumPlateLayout {
    /** Host node size in design units (also the touch area). */
    width: number;
    height: number;
    /** Scale of the sprite node; its content size is spriteWidth x spriteHeight. */
    scale: number;
    spriteWidth: number;
    spriteHeight: number;
    textWidth: number;
    textHeight: number;
    /** Offset of the text box center from the node center. */
    textX: number;
    textY: number;
}

export interface PremiumPlateInput {
    spec: PremiumButtonSpec;
    /** Slot border [top, right, bottom, left] in texture pixels. */
    border: [number, number, number, number];
    cssScale: number;
    minTouchCssPx: number;
    textReserve: number;
    /** Text width at the desired font size, used only when width is omitted. */
    textWidth: number;
    width?: number;
    height?: number;
}

export function layoutPremiumPlate(input: PremiumPlateInput): PremiumPlateLayout {
    const { spec, border, cssScale } = input;
    const [texW, texH] = spec.texture;
    const [left, top, right, bottom] = spec.textInset;
    const touch = input.minTouchCssPx / cssScale;
    let height = Math.max(input.height ?? spec.cssSize[1] / cssScale, touch);
    let width: number;
    if (spec.stretch) {
        const capScale = height / texH;
        const auto = Math.max(spec.cssSize[0] / cssScale, input.textWidth * input.textReserve + (left + right) * capScale);
        width = Math.max(input.width ?? auto, touch, (border[1] + border[3]) * capScale);
    } else {
        // Fixed aspect: a requested width only counts when no height is given.
        if (input.height === undefined && input.width !== undefined) height = Math.max(input.width * texH / texW, touch);
        width = height * texW / texH;
    }
    const scale = height / texH;
    return {
        width,
        height,
        scale,
        spriteWidth: width / scale,
        spriteHeight: texH,
        textWidth: Math.max(0, width - (left + right) * scale),
        textHeight: Math.max(0, height - (top + bottom) * scale),
        textX: (left - right) * scale / 2,
        textY: (bottom - top) * scale / 2,
    };
}

export interface PremiumSquareIconLayout {
    /** Icon edge length in design units (square). */
    size: number;
    /** Icon center offset from the plate center; positive is up. */
    y: number;
}

/** Icon sits centered when alone; with a short text it moves to the upper part of the plate. */
export function layoutSquareIcon(width: number, height: number, hasText: boolean): PremiumSquareIconLayout {
    const edge = Math.max(0, Math.min(width, height));
    if (!hasText) return { size: edge * 0.6, y: 0 };
    return { size: edge * 0.5, y: height * 0.14 };
}

export interface PremiumPlaqueLayout {
    width: number;
    height: number;
    /** Design units per texture pixel. */
    scale: number;
    textWidth: number;
    textHeight: number;
    fontSize: number;
    wrap: boolean;
}

/** Title plate: fixed css size, text shrinks to the css minimum (never smaller), then wraps. */
export function layoutPremiumPlaque(spec: PremiumPlaqueSpec, cssScale: number, text: string, fontCssPx: number, width?: number): PremiumPlaqueLayout {
    const [, texH] = spec.texture;
    const height = spec.cssSize[1] / cssScale;
    const plateWidth = width ?? spec.cssSize[0] / cssScale;
    const scale = height / texH;
    const [left, top, right, bottom] = spec.textInset;
    const textWidth = Math.max(0, plateWidth - (left + right) * scale);
    const textHeight = Math.max(0, height - (top + bottom) * scale);
    const fit = fitPremiumText(text, textWidth, Math.ceil(fontCssPx / cssScale), Math.ceil(spec.minFontCssPx / cssScale));
    return { width: plateWidth, height, scale, textWidth, textHeight, fontSize: fit.fontSize, wrap: fit.wrap };
}

export interface PremiumSealLayout {
    width: number;
    height: number;
    /** A seal never takes touches; it only blocks input underneath it. */
    blocksTouch: boolean;
}

export function layoutPremiumSeal(spec: PremiumSealSpec, cssScale: number): PremiumSealLayout {
    return { width: spec.cssSize[0] / cssScale, height: spec.cssSize[1] / cssScale, blocksTouch: true };
}

export interface PremiumBarLayout {
    width: number;
    height: number;
    trackScale: number;
    trackSpriteWidth: number;
    fillScale: number;
    fillSpriteHeight: number;
    /** 0 means the fill is hidden. */
    fillSpriteWidth: number;
    /** Left edge of the fill, relative to the node center. */
    fillX: number;
}

/**
 * The whole bar is one uniform node scale, so the nine-slice side borders grow with the
 * display height (a 2x taller bar has 2x side borders) without any extra rule.
 */
export function layoutPremiumBar(
    spec: PremiumProgressSpec,
    fillBorder: [number, number, number, number],
    ratio: number,
    cssScale: number,
    width?: number,
    height?: number,
): PremiumBarLayout {
    const texH = spec.texture[1];
    const fillH = spec.fillTexture[1];
    const [left, top, right, bottom] = spec.fillInset;
    const h = height ?? spec.cssSize[1] / cssScale;
    const trackScale = h / texH;
    const w = width ?? spec.cssSize[0] / cssScale;
    const fillScale = (texH - top - bottom) * trackScale / fillH;
    const full = Math.max(0, w - (left + right) * trackScale) / fillScale;
    const clamped = ratio > 0 ? Math.min(1, ratio) : 0;
    // A nine-slice sprite narrower than its two caps would fold over itself.
    const fillSpriteWidth = clamped === 0 ? 0 : Math.min(full, Math.max(fillBorder[1] + fillBorder[3], full * clamped));
    return {
        width: w,
        height: h,
        trackScale,
        trackSpriteWidth: w / trackScale,
        fillScale,
        fillSpriteHeight: fillH,
        fillSpriteWidth,
        fillX: -w / 2 + left * trackScale,
    };
}

/**
 * Plate art of an exact design size even below the touch minimum (display-only plates):
 * the plate is laid out larger and the node scaled down by `scale`.
 */
export function premiumPlateFit(width: number, height: number, cssScale: number, minTouchCssPx = 44): { width: number; height: number; scale: number } {
    const touch = minTouchCssPx / cssScale;
    const scale = height > 0 && height < touch ? height / touch : 1;
    return { width: width / scale, height: height / scale, scale };
}

export type PremiumRgb = [number, number, number];

/** Parses "#RRGGBB" (the config form). Anything else returns black. */
export function parseHexRgb(hex: string): PremiumRgb {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixChannel(a: number, b: number, t: number): number {
    return Math.round(a + (b - a) * t);
}

function mixRgb(a: PremiumRgb, b: PremiumRgb, t: number): PremiumRgb {
    return [mixChannel(a[0], b[0], t), mixChannel(a[1], b[1], t), mixChannel(a[2], b[2], t)];
}

const METAL_LIGHT: PremiumRgb = [246, 231, 176];
const METAL_DARK: PremiumRgb = [110, 78, 24];

/** Flat base color per button state; the same rule for every kind. */
export function placeholderToneRgb(base: PremiumRgb, state: PremiumButtonState): PremiumRgb {
    if (state === 'pressed') return mixRgb(base, [0, 0, 0], 0.14);
    if (state === 'disabled') return mixRgb(base, [90, 94, 104], 0.6);
    if (state === 'selected') return mixRgb(base, [255, 255, 255], 0.16);
    return base;
}

/** Coverage (0..1) of a rounded rect inset by `inset`, sampled at pixel center (px, py). */
function roundRectCoverage(px: number, py: number, w: number, h: number, inset: number, radius: number): number {
    const x0 = inset;
    const y0 = inset;
    const x1 = w - inset;
    const y1 = h - inset;
    if (radius <= 0) return px > x0 && px < x1 && py > y0 && py < y1 ? 1 : 0;
    const cx = Math.min(Math.max(px, x0 + radius), x1 - radius);
    const cy = Math.min(Math.max(py, y0 + radius), y1 - radius);
    const d = Math.hypot(px - cx, py - cy);
    return Math.min(1, Math.max(0, radius - d + 0.5));
}

/** Solid fill: lit top edge, slightly shaded bottom edge. */
function fillRowRgb(base: PremiumRgb, y: number, h: number, edge: number): PremiumRgb {
    if (edge <= 0) return base;
    const lit = y < edge ? (edge - y) / edge : 0;
    const shaded = y >= h - edge ? (y - (h - edge) + 1) / edge : 0;
    return mixRgb(mixRgb(base, [255, 255, 255], 0.5 * lit), [0, 0, 0], 0.22 * shaded);
}

/** Thin metal ring: light at the top, dark at the bottom, base color at the middle. */
function metalRowRgb(base: PremiumRgb, y: number, h: number): PremiumRgb {
    const t = (y + 0.5) / h;
    return t < 0.5 ? mixRgb(METAL_LIGHT, base, t * 2) : mixRgb(base, METAL_DARK, (t - 0.5) * 2);
}

export interface PremiumPlaceholderInput {
    width: number;
    height: number;
    base: PremiumRgb;
    mode: PremiumPlaceholderMode;
    radius: number;
    edge: number;
    ringWidth: number;
}

/** RGBA8888 pixels, row 0 first. Transparent outside the rounded corners. */
export function renderPremiumPlaceholder(input: PremiumPlaceholderInput): Uint8Array {
    const { width, height, base, mode, radius, edge, ringWidth } = input;
    const data = new Uint8Array(width * height * 4);
    const innerRadius = Math.max(0, radius - ringWidth);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const outer = roundRectCoverage(px, py, width, height, 0, radius);
            let alpha = outer;
            let rgb: PremiumRgb;
            if (mode === 'ring') {
                const inner = roundRectCoverage(px, py, width, height, ringWidth, innerRadius);
                alpha = outer * (1 - inner);
                rgb = metalRowRgb(base, y, height);
            } else {
                rgb = fillRowRgb(base, y, height, edge);
            }
            const i = (y * width + x) * 4;
            data[i] = rgb[0];
            data[i + 1] = rgb[1];
            data[i + 2] = rgb[2];
            data[i + 3] = Math.round(alpha * 255);
        }
    }
    return data;
}

/** Placeholder input for a config spec, a texture size and a button state. */
export function premiumPlaceholderInput(
    spec: PremiumPlaceholderSpec,
    size: [number, number],
    state: PremiumButtonState,
): PremiumPlaceholderInput {
    const mode: PremiumPlaceholderMode = spec.mode ?? 'fill';
    return {
        width: size[0],
        height: size[1],
        base: placeholderToneRgb(parseHexRgb(spec.base), state),
        mode,
        radius: spec.radius ?? 0,
        edge: spec.edge ?? 2,
        ringWidth: spec.ringWidth ?? 4,
    };
}

/** Fill alpha multiplier for a glass plate in a button state; normal and selected keep the base alpha. */
export function glassStateAlphaScale(glass: PremiumGlassSpec, state: PremiumButtonState): number {
    if (state === 'pressed') return glass.pressedAlphaScale;
    if (state === 'disabled') return glass.disabledAlphaScale;
    return 1;
}

export interface PremiumGlassPlateInput {
    width: number;
    height: number;
    fill: PremiumRgb;
    /** 0..1 */
    fillAlpha: number;
    edge: PremiumRgb;
    /** 0..1 */
    edgeAlpha: number;
    edgeWidth: number;
    radius: number;
}

/** Glass plate input for a config spec at a size, with a fill alpha multiplier. */
export function premiumGlassPlateInput(spec: PremiumGlassPlateSpec, size: [number, number], alphaScale: number): PremiumGlassPlateInput {
    return {
        width: size[0],
        height: size[1],
        fill: parseHexRgb(spec.fill),
        fillAlpha: Math.min(1, Math.max(0, spec.fillAlpha * alphaScale)),
        edge: parseHexRgb(spec.edge),
        edgeAlpha: Math.min(1, Math.max(0, spec.edgeAlpha)),
        edgeWidth: Math.max(0, spec.edgeWidth),
        radius: Math.max(0, spec.radius),
    };
}

/**
 * RGBA8888 pixels, row 0 first, non-premultiplied. The fill is translucent over the scene,
 * and a thin edge ring sits on the outer rim. Transparent outside the rounded corners.
 */
export function renderGlassPlate(input: PremiumGlassPlateInput): Uint8Array {
    const { width, height, fill, fillAlpha, edge, edgeAlpha, edgeWidth, radius } = input;
    const data = new Uint8Array(width * height * 4);
    const innerRadius = Math.max(0, radius - edgeWidth);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const outer = roundRectCoverage(px, py, width, height, 0, radius);
            const inner = roundRectCoverage(px, py, width, height, edgeWidth, innerRadius);
            const fillCov = inner * fillAlpha;
            const edgeCov = Math.max(0, outer - inner) * edgeAlpha;
            const a = fillCov + edgeCov;
            const i = (y * width + x) * 4;
            if (a <= 0) continue;
            for (let c = 0; c < 3; c++) {
                data[i + c] = Math.round((fill[c] * fillCov + edge[c] * edgeCov) / a);
            }
            data[i + 3] = Math.round(Math.min(1, a) * 255);
        }
    }
    return data;
}

export interface PremiumGlassPanelLayout {
    width: number;
    height: number;
    /** false = bare row: no backing plate is drawn, only the layout box is kept. */
    backed: boolean;
}

/** A panel keeps its design size; a bare row has no backing plate but keeps its box. */
export function layoutGlassPanel(width: number, height: number, bare: boolean): PremiumGlassPanelLayout {
    return { width: Math.max(0, width), height: Math.max(0, height), backed: !bare };
}

/**
 * Straight edge segments [x1, y1, x2, y2] for a centered box (origin at its center).
 * The frame art only paints the corners, so these lines fill the gaps between corner insets.
 * Returns none when the box is too small to keep a straight run.
 */
export function frameEdgeSegments(width: number, height: number, inset: number, thickness: number): Array<[number, number, number, number]> {
    const w = Math.max(0, width);
    const h = Math.max(0, height);
    const i = Math.max(0, inset);
    const t = Math.max(0, thickness) / 2;
    if (w <= 2 * i || h <= 2 * i) return [];
    const left = -w / 2 + i;
    const right = w / 2 - i;
    const top = h / 2 - t;
    const bottom = -h / 2 + t;
    const vLeft = -w / 2 + t;
    const vRight = w / 2 - t;
    const vTop = h / 2 - i;
    const vBottom = -h / 2 + i;
    return [
        [left, top, right, top],
        [left, bottom, right, bottom],
        [vLeft, vBottom, vLeft, vTop],
        [vRight, vBottom, vRight, vTop],
    ];
}
