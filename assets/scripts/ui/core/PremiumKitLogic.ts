// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumKitLogic — state and sizing rules of the premium UI kit (pure, no engine import).
 *
 * Every texture path, border, color and state mapping lives in
 * resources/ui-spec/skins/premium-kit-default.json (a UISkinManifest plus a `kit` section),
 * so replacing the placeholder art only touches that file.
 */
import type { UISkinManifest } from './UISpecTypes';

export const PREMIUM_KIT_SKIN_PATH = 'ui-spec/skins/premium-kit-default';

export type PremiumButtonKind = 'primary' | 'secondary' | 'tab' | 'price';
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
    fills: Record<string, string>;
    texture: [number, number];
    cssSize: [number, number];
    /** Fill area inset [left, top, right, bottom] inside the track, in texture pixels. */
    fillInset: [number, number, number, number];
    label: string;
}

export interface PremiumKitSpec {
    minTouchCssPx: number;
    minFontCssPx: number;
    /** Width reserve for longer translations when the kit picks the width itself. */
    textReserve: number;
    texturePxPerCssPx: number;
    buttons: Record<PremiumButtonKind, PremiumButtonSpec>;
    progress: PremiumProgressSpec;
    frames: Record<string, { skin: string; texture: [number, number] }>;
}

export interface PremiumKitManifest extends UISkinManifest {
    kit: PremiumKitSpec;
}

export function isPremiumKitManifest(value: unknown): value is PremiumKitManifest {
    if (typeof value !== 'object' || value === null || !('slots' in value) || !('kit' in value)) return false;
    const kit = value.kit;
    return typeof kit === 'object' && kit !== null && 'buttons' in kit && 'progress' in kit && 'frames' in kit;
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

export interface PremiumBarLayout {
    width: number;
    height: number;
    trackScale: number;
    trackSpriteWidth: number;
    fillScale: number;
    /** 0 means the fill is hidden. */
    fillSpriteWidth: number;
    /** Left edge of the fill, relative to the node center. */
    fillX: number;
}

export function layoutPremiumBar(
    spec: PremiumProgressSpec,
    fillBorder: [number, number, number, number],
    ratio: number,
    cssScale: number,
    width?: number,
    height?: number,
): PremiumBarLayout {
    const texH = spec.texture[1];
    const [left, top, right, bottom] = spec.fillInset;
    const h = height ?? spec.cssSize[1] / cssScale;
    const trackScale = h / texH;
    const w = width ?? spec.cssSize[0] / cssScale;
    const fillScale = (texH - top - bottom) * trackScale / texH;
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
