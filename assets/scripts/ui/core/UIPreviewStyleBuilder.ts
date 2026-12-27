// @spec-source → 見 docs/cross-reference-index.md
/**
 * UIPreviewStyleBuilder
 *
 * 負責所有視覺樣式的套用，包括：
 *   - 背景 skin（color-rect / sprite-frame）
 *   - 按鈕 skin（多狀態 sprite）
 *   - Label 樣式套用
 *   - Sprite 類型與 9-slice inset 設定
 *   - Widget 對齊設定
 *
 * 不持有自己的場景狀態，依賴外部傳入的 UISkinResolver 與 fontCache。
 * 可被 UIPreviewBuilder 與 UIPreviewShadowManager 共用。
 *
 * Unity 對照：相當於 UIStyleApplier + UILayoutHelper 的組合
 */
import { Node, Sprite, Label, Button, Font, Color, Vec2, UITransform, Widget, director, view } from 'cc';
import { LabelCharAtlasBudget, isLetterSpacingVisible } from './LabelCharAtlasBudget';
import { runWithDeferredLayout } from './LabelLayoutDeferral';
import { RoundedRectBackground } from '../components/RoundedRectBackground';
import { SolidBackground } from '../components/SolidBackground';
import { GradientBackground, GradientColorStop } from '../components/GradientBackground';
import { ShadowBackground, ShadowLayerDef } from '../components/ShadowBackground';
import { UISkinResolver, ResolvedButtonSkin, ResolvedLabelStyle } from './UISkinResolver';

/** 文字陰影模糊上限＝字級 × 此比例；實測字級 48 模糊 20 被切、8 完整 */
const LABEL_SHADOW_BLUR_MAX_RATIO = 1 / 6;

/** 按鈕視覺狀態（對照 Unity Selectable.SelectionState） */
export type ButtonVisualState = 'normal' | 'pressed' | 'hover' | 'disabled' | 'selected';

export class UIPreviewStyleBuilder {

    constructor(
        private readonly skinResolver: UISkinResolver,
        private readonly fontCache: Map<string, Font | null>,
    ) {}

    // ─── 背景 Skin ────────────────────────────────────────────────────────────

    /**
     * 套用背景 skin 到節點（color-rect 或 sprite-frame）。
     * 回傳 true 代表套用成功；false 代表找不到資源（呼叫端可做 fallback）。
     * Unity 對照：Image.color + Image.sprite 的分支邏輯
     */
    /** 由建版器指定：畫面沒顯示時把大圖留到顯示再套；回 true 表示已接手 */
    deferArt: ((node: Node, skinSlot: string, apply: () => Promise<unknown>) => boolean) | null = null;

    async applyBackgroundSkin(node: Node, skinSlot: string): Promise<boolean> {
        const slot = this.skinResolver.getSlot(skinSlot);
        if ((slot as { loadOnShow?: boolean } | null)?.loadOnShow
            && this.deferArt?.(node, skinSlot, () => this.applyBackgroundSkin(node, skinSlot))) return true;
        const resolveOpacity = (rawOpacity: unknown): number | null => {
            if (typeof rawOpacity !== 'number' || Number.isNaN(rawOpacity)) {
                return null;
            }
            const opacityValue = rawOpacity <= 1 ? Math.round(rawOpacity * 255) : Math.round(rawOpacity);
            return Math.max(0, Math.min(255, opacityValue));
        };

        if (slot && (slot as any).kind === 'transparent') {
            const sprite = node.getComponent(Sprite);
            if (sprite) {
                sprite.enabled = false;
            }
            const solid = node.getComponent(SolidBackground);
            if (solid) {
                solid.enabled = false;
            }
            const shadow = node.getComponent(ShadowBackground);
            if (shadow) {
                shadow.enabled = false;
            }
            const roundedRect = node.getComponent(RoundedRectBackground);
            if (roundedRect) {
                roundedRect.enabled = false;
            }
            const gradient = node.getComponent(GradientBackground);
            if (gradient) {
                gradient.enabled = false;
            }
            return true;
        }

        if (slot && (slot as any).kind === 'gradient-rect') {
            if ((slot as any).visualStates) {
                (node as any)._proceduralButtonStates = (slot as any).visualStates;
            }
            const solid = node.getComponent(SolidBackground);
            if (solid) {
                solid.enabled = false;
            }
            const shadow = node.getComponent(ShadowBackground);
            if (shadow) {
                shadow.enabled = false;
            }
            const roundedRect = node.getComponent(RoundedRectBackground);
            if (roundedRect) {
                roundedRect.enabled = false;
            }

            const gradient = (slot as any).gradient || {};
            const stops = this._resolveGradientStops(gradient);
            const borderWidthRaw = (slot as any).borderWidth ?? (slot as any).strokeWidth;
            const borderWidth = typeof borderWidthRaw === 'number' && !Number.isNaN(borderWidthRaw)
                ? Math.max(0, borderWidthRaw)
                : 0;
            const cornerRadius = this._resolveCornerRadius(slot);
            const borderColorKey = (slot as any).borderColor ?? (slot as any).strokeColor;
            const hasRepeatingLayer = Array.isArray((slot as any).backgroundLayers)
                && (slot as any).backgroundLayers.some((layer: any) => layer?.kind === 'gradient' && layer.gradient?.repeating === true);
            const gradientShape = {
                cornerRadius,
                cornerRadii: (slot as any).cornerRadii,
                borderSides: (slot as any).borderSides,
                borderWidth,
                borderColor: typeof borderColorKey === 'string'
                    ? this.skinResolver.resolveColor(borderColorKey)
                    : new Color(255, 255, 255, 0),
                repeating: gradient.repeating === true || hasRepeatingLayer,
                repeatSpanPx: typeof gradient.repeatSpanPx === 'number'
                    ? gradient.repeatSpanPx
                    : undefined,
                repeatSpanRatio: typeof gradient.repeatSpanRatio === 'number'
                    ? gradient.repeatSpanRatio
                    : undefined,
            };
            const alpha = resolveOpacity((slot as any).alpha ?? (slot as any).opacity) ?? 255;
            this._applyGradient(node, gradient, stops, gradientShape, alpha);
            this._syncGradientOverlayLayers(node, (slot as any).backgroundLayers, gradientShape, alpha);
            return true;
        }

        if (slot && (slot as any).kind === 'shadow-set') {
            const solid = node.getComponent(SolidBackground);
            if (solid) {
                solid.enabled = false;
            }
            const roundedRect = node.getComponent(RoundedRectBackground);
            if (roundedRect) {
                roundedRect.enabled = false;
            }
            const gradient = node.getComponent(GradientBackground);
            if (gradient) {
                gradient.enabled = false;
            }

            const shadowLayers: ShadowLayerDef[] = Array.isArray((slot as any).boxShadows)
                ? (slot as any).boxShadows.map((shadow: any) => ({
                    x: typeof shadow.x === 'number' ? shadow.x : 0,
                    y: typeof shadow.y === 'number' ? shadow.y : 0,
                    blur: typeof shadow.blur === 'number' ? shadow.blur : 0,
                    spread: typeof shadow.spread === 'number' ? shadow.spread : 0,
                    color: this._resolveGradientColor(shadow.color || 'rgba(0,0,0,0.35)'),
                    inset: !!shadow.inset,
                }))
                : [];
            const background = node.getComponent(ShadowBackground) || node.addComponent(ShadowBackground);
            background.enabled = true;
            background.setShadows(shadowLayers, (slot as any).padding, this._resolveCornerRadius(slot));
            const alpha = resolveOpacity((slot as any).alpha ?? (slot as any).opacity);
            background.setTintColor(new Color(255, 255, 255, alpha ?? 255));
            return true;
        }

        // 純色背景
        if (slot && (slot.kind === 'color-rect' || (slot as any).kind === 'color')) {
            const resolvedColor = this.skinResolver.resolveColor((slot as any).color);
            const alpha = resolveOpacity((slot as any).alpha ?? (slot as any).opacity);
            // alpha / opacity 寫入 SolidBackground 的 color.a：元件會烘進貼圖，不會壓暗子節點（Labels 等）
            // Unity 對照：Image.color = new Color(r,g,b,a) 只影響自身 renderer，不 cascade
            if (alpha !== null) {
                resolvedColor.a = alpha;
            }
            const borderWidthRaw = (slot as any).borderWidth ?? (slot as any).strokeWidth;
            const borderWidth = typeof borderWidthRaw === 'number' && !Number.isNaN(borderWidthRaw)
                ? Math.max(0, borderWidthRaw)
                : 0;
            const cornerRadius = this._resolveCornerRadius(slot);
            const borderColorKey = (slot as any).borderColor ?? (slot as any).strokeColor;
            const usesRoundedRect = cornerRadius > 0 || borderWidth > 0 || typeof borderColorKey === 'string';
            const cornerRadii = (slot as any).cornerRadii;
            const borderSides = (slot as any).borderSides;

            // 有圓角或邊框一律改用 GradientBackground 單色填滿：它以覆蓋率反鋸齒並支援四角／各邊不同；
            // RoundedRectBackground 的 Graphics 描線在 1px 時落在像素中間，邊框被抹淡
            if (usesRoundedRect || Array.isArray(cornerRadii) || borderSides) {
                const sprite = node.getComponent(Sprite);
                if (sprite) sprite.enabled = true;
                const solid = node.getComponent(SolidBackground);
                if (solid) solid.enabled = false;
                const rounded = node.getComponent(RoundedRectBackground);
                if (rounded) rounded.enabled = false;
                const background = node.getComponent(GradientBackground) || node.addComponent(GradientBackground);
                background.enabled = true;
                background.setLinearGradient(180, [
                    { color: resolvedColor, offset: 0 },
                    { color: resolvedColor, offset: 1 },
                ], {
                    cornerRadius,
                    cornerRadii,
                    borderSides,
                    borderWidth,
                    borderColor: typeof borderColorKey === 'string'
                        ? this.skinResolver.resolveColor(borderColorKey)
                        : new Color(0, 0, 0, 0),
                });
                return true;
            }

            if (usesRoundedRect) {
                const sprite = node.getComponent(Sprite);
                if (sprite) {
                    sprite.enabled = false;
                }

                const solid = node.getComponent(SolidBackground);
                if (solid) {
                    solid.enabled = false;
                }

                const roundedRect = node.getComponent(RoundedRectBackground) || node.addComponent(RoundedRectBackground);
                roundedRect.enabled = true;
                roundedRect.fillColor = resolvedColor;
                roundedRect.cornerRadius = cornerRadius;
                roundedRect.borderWidth = borderWidth;
                roundedRect.borderColor = typeof borderColorKey === 'string'
                    ? this.skinResolver.resolveColor(borderColorKey)
                    : new Color(0, 0, 0, 0);
                return true;
            }

            const roundedRect = node.getComponent(RoundedRectBackground);
            if (roundedRect) {
                roundedRect.enabled = false;
            }
            const shadow = node.getComponent(ShadowBackground);
            if (shadow) {
                shadow.enabled = false;
            }

            const sprite = node.getComponent(Sprite);
            if (sprite) {
                sprite.enabled = true;
            }

            const bg = node.getComponent(SolidBackground) || node.addComponent(SolidBackground);
            bg.enabled = true;
            bg.color = resolvedColor;
            return true;
        }

        // 圖片背景
        const frame = await this.skinResolver.getSpriteFrame(skinSlot);
        if (!frame) return false;

        const sprite = node.getComponent(Sprite) || node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        const alpha = resolveOpacity((slot as any)?.opacity ?? (slot as any)?.alpha);
        if (alpha !== null) {
            sprite.color = new Color(sprite.color.r, sprite.color.g, sprite.color.b, alpha);
        }
        if (slot?.kind === 'sprite-frame') {
            this.applySpriteSkin(sprite, slot.spriteType, slot.border);
        } else if (slot?.kind === 'button-skin') {
            this.applySpriteSkin(sprite, slot.spriteType, slot.border);
        }
        return true;
    }

    private _resolveGradientColor(rawColor: unknown, rawOpacity?: unknown): Color {
        const opacity = typeof rawOpacity === 'number' && !Number.isNaN(rawOpacity)
            ? Math.max(0, Math.min(1, rawOpacity))
            : 1;
        if (typeof rawColor !== 'string') {
            return new Color(255, 255, 255, Math.round(255 * opacity));
        }
        const raw = rawColor.trim();
        if (raw.toLowerCase() === 'transparent') {
            return new Color(0, 0, 0, 0);
        }
        const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
        if (rgb) {
            const alpha = rgb[4] != null ? Math.max(0, Math.min(1, Number(rgb[4]))) : 1;
            return new Color(
                Math.max(0, Math.min(255, Number(rgb[1]) || 0)),
                Math.max(0, Math.min(255, Number(rgb[2]) || 0)),
                Math.max(0, Math.min(255, Number(rgb[3]) || 0)),
                Math.round(255 * alpha * opacity),
            );
        }
        const color = this.skinResolver.resolveColor(raw);
        color.a = Math.round(color.a * opacity);
        return color;
    }

    /**
     * CSS interpolates gradients in premultiplied alpha, so fading to `transparent` keeps the
     * neighbour's hue instead of darkening. Straight-alpha interpolation gives the same result
     * when a fully transparent stop borrows the RGB of its nearest visible neighbour.
     */
    private _resolveGradientStops(gradient: any): GradientColorStop[] {
        const stops: GradientColorStop[] = Array.isArray(gradient?.stops)
            ? gradient.stops.map((stop: any) => ({
                color: this._resolveGradientColor(stop.color, stop.opacity),
                offset: typeof stop.offset === 'number' ? stop.offset : 0,
            }))
            : [];
        for (let i = 0; i < stops.length; i += 1) {
            if (stops[i].color.a !== 0) continue;
            let source: Color | null = null;
            for (let d = 1; d < stops.length && !source; d += 1) {
                const before = stops[i - d];
                const after = stops[i + d];
                if (before && before.color.a > 0) source = before.color;
                else if (after && after.color.a > 0) source = after.color;
            }
            if (source) stops[i] = { ...stops[i], color: new Color(source.r, source.g, source.b, 0) };
        }
        return stops;
    }

    private _applyGradient(target: Node, gradient: any, stops: GradientColorStop[], shape: any, alpha: number): void {
        const background = target.getComponent(GradientBackground) || target.addComponent(GradientBackground);
        background.enabled = true;
        if (gradient.type === 'radial') {
            background.setRadialGradient(stops, {
                ...shape,
                center: this._resolveGradientPoint(gradient.center, { x: 0.5, y: 0.5 }),
                radius: this._resolveGradientPoint(gradient.radius, { x: 0.5, y: 0.5 }),
            });
        } else {
            background.setLinearGradient(typeof gradient.angle === 'number' ? gradient.angle : 180, stops, shape);
        }
        background.setTintColor(new Color(255, 255, 255, alpha));
    }

    /**
     * CSS paints multiple background layers with the first one on top. The node itself draws the
     * bottom layer (slot.gradient); every gradient layer above it gets a full-size child drawn
     * before the node's real children, ordered so the first CSS layer ends up topmost.
     */
    private _syncGradientOverlayLayers(node: Node, backgroundLayers: any, shape: any, alpha: number): void {
        const layers = Array.isArray(backgroundLayers) ? backgroundLayers : [];
        const overlays = layers.slice(0, -1).filter((layer: any) => layer?.kind === 'gradient' && layer.gradient);
        const nodeTransform = node.getComponent(UITransform);
        const overlayShape = { ...shape, borderWidth: 0 };
        for (let i = 0; i < overlays.length; i += 1) {
            const name = `__bgLayer_${i}`;
            let child = node.getChildByName(name);
            if (!child) {
                child = new Node(name);
                child.layer = node.layer;
                node.addChild(child);
            }
            const transform = child.getComponent(UITransform) || child.addComponent(UITransform);
            if (nodeTransform) {
                transform.setContentSize(nodeTransform.width, nodeTransform.height);
                transform.setAnchorPoint(nodeTransform.anchorX, nodeTransform.anchorY);
            }
            const widget = child.getComponent(Widget) || child.addComponent(Widget);
            widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
            widget.top = widget.bottom = widget.left = widget.right = 0;
            // Bottom-most overlay (last CSS layer) first; overlay 0 (first CSS layer) last.
            child.setSiblingIndex(overlays.length - 1 - i);
            const gradient = overlays[i].gradient;
            this._applyGradient(child, gradient, this._resolveGradientStops(gradient), overlayShape, alpha);
        }
        for (let i = overlays.length; ; i += 1) {
            const stale = node.getChildByName(`__bgLayer_${i}`);
            if (!stale) break;
            stale.removeFromParent();
            stale.destroy();
        }
    }

    private _resolveGradientPoint(rawPoint: unknown, fallback: { x: number; y: number }): { x: number; y: number } {
        if (!rawPoint || typeof rawPoint !== 'object') {
            return fallback;
        }
        const point = rawPoint as { x?: unknown; y?: unknown };
        return {
            x: typeof point.x === 'number' && Number.isFinite(point.x) ? point.x : fallback.x,
            y: typeof point.y === 'number' && Number.isFinite(point.y) ? point.y : fallback.y,
        };
    }

    private _resolveCornerRadius(slot: unknown): number {
        const raw = (slot as any)?.cornerRadius ?? (slot as any)?.radius ?? (slot as any)?.border?.radius;
        if (typeof raw === 'number' && !Number.isNaN(raw)) {
            return Math.max(0, raw);
        }
        if (typeof raw === 'string') {
            const parsed = Number(raw.replace(/px$/i, '').trim());
            return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
        }
        if (raw && typeof raw === 'object') {
            const values = ['tl', 'tr', 'br', 'bl']
                .map(key => (raw as Record<string, unknown>)[key])
                .filter((value): value is number => typeof value === 'number' && !Number.isNaN(value));
            return values.length > 0 ? Math.max(0, ...values) : 0;
        }
        return 0;
    }

    // ─── 按鈕 Skin ────────────────────────────────────────────────────────────

    /**
     * 套用按鈕 skin（多狀態 sprite）到節點。
     * 回傳 true 代表套用成功。
     * Unity 對照：Button.SpriteState + SpriteSwapper
     */
    async applyButtonSkin(node: Node, slotId: string, button: Button): Promise<boolean> {
        const slot = this.skinResolver.getSlot(slotId);
        if (!slot || slot.kind !== 'button-skin') return false;

        const skin = await this.skinResolver.getButtonSkin(slotId);
        if (!skin?.normal) return false;

        const sprite = node.getComponent(Sprite) || node.addComponent(Sprite);
        const stateMap: Record<ButtonVisualState, ResolvedButtonSkin['normal']> = {
            normal:   this.prepareButtonFrame(skin.normal,                    slot.border),
            pressed:  this.prepareButtonFrame(skin.pressed  ?? skin.normal,   slot.border),
            hover:    this.prepareButtonFrame(skin.hover    ?? skin.normal,   slot.border),
            disabled: this.prepareButtonFrame(skin.disabled ?? skin.normal,   slot.border),
            selected: this.prepareButtonFrame(skin.selected ?? skin.normal,   slot.border),
        };

        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = stateMap.normal;
        this.applySpriteSkin(sprite, slot.spriteType, slot.border);

        button.transition    = Button.Transition.SPRITE;
        button.normalSprite  = stateMap.normal;
        button.pressedSprite = stateMap.pressed;
        button.hoverSprite   = stateMap.hover;
        button.disabledSprite = stateMap.disabled;
        // 快取各狀態 frame 供 setButtonVisualState 使用
        (button as any)._buttonSkinStateMap = stateMap;
        (node as any)._buttonSkinStateMap = stateMap;
        return true;
    }

    /**
     * 為按鈕 frame 設定 9-slice border inset。
     * Unity 對照：Sprite.border（四邊 sliced 距離）
     */
    prepareButtonFrame(
        frame: ResolvedButtonSkin['normal'],
        border?: [number, number, number, number],
    ): ResolvedButtonSkin['normal'] {
        if (!frame) return null;
        if (border) {
            const [top, right, bottom, left] = border;
            frame.insetTop    = top;
            frame.insetRight  = right;
            frame.insetBottom = bottom;
            frame.insetLeft   = left;
        }
        return frame;
    }

    // ─── Sprite 類型 ──────────────────────────────────────────────────────────

    /**
     * 設定 Sprite 顯示類型（simple / sliced / tiled）並寫入 9-slice inset。
     * Unity 對照：Image.type（Simple / Sliced / Tiled）+ Sprite.border
     */
    applySpriteSkin(
        sprite: Sprite,
        spriteType: 'simple' | 'sliced' | 'tiled',
        border?: [number, number, number, number],
    ): void {
        switch (spriteType) {
            case 'sliced': sprite.type = Sprite.Type.SLICED; break;
            case 'tiled':  sprite.type = Sprite.Type.TILED;  break;
            default:       sprite.type = Sprite.Type.SIMPLE; break;
        }

        if (!border || !sprite.spriteFrame) return;

        const [top, right, bottom, left] = border;
        sprite.spriteFrame.insetTop    = top;
        sprite.spriteFrame.insetRight  = right;
        sprite.spriteFrame.insetBottom = bottom;
        sprite.spriteFrame.insetLeft   = left;
    }

    // ─── Label 樣式 ───────────────────────────────────────────────────────────

    /**
     * 套用 LabelStyle 到 Label 元件。
     * 若 buildScreen 時已預載字型，此處直接從 fontCache 取用。
     * Unity 對照：TMP_Text 的各屬性賦值
     */
    applyLabelStyle(label: Label, style: ResolvedLabelStyle): void {
        label.fontSize        = style.fontSize;
        label.lineHeight      = style.lineHeight;
        label.color           = style.color;
        label.spacingX        = style.letterSpacing;
        label.horizontalAlign = style.horizontalAlign;
        label.verticalAlign   = style.verticalAlign;
        // overflow floor：不允許 skin 將 overflow 設為 NONE（0），
        // 強制最低保障為 SHRINK（2），確保文字永不溢出容器。
        // CLAMP(1)、RESIZE_HEIGHT(3) 同樣安全，准許使用。
        // Unity 對照：TextMeshPro 永遠啟用 AutoSize 作為底線
        label.overflow = style.overflow === 0 ? 2 : style.overflow;
        if (style.outlineColor) {
            label.outlineColor = style.outlineColor;
        }
        if (style.outlineWidth !== undefined) {
            label.outlineWidth = style.outlineWidth;
        }
        // R-11: 原生 Label shadow，converter 在 layout 階段已把 CSS text-shadow
        // 解析為 { color, offsetX, offsetY, blur }；此處只做 runtime wiring。
        if (style.shadow) {
            label.enableShadow = true;
            label.shadowColor  = style.shadow.color;
            label.shadowOffset = new Vec2(style.shadow.offsetX, style.shadow.offsetY);
            // Cocos 字貼圖不替模糊留邊距，模糊過大會把字本身切掉（PROG-2-1648），依字級設上限
            const maxBlur = Math.max(1, Math.round((style.fontSize || label.fontSize) * LABEL_SHADOW_BLUR_MAX_RATIO));
            label.shadowBlur   = Math.min(style.shadow.blur || 0, maxBlur);
        }
        label.isItalic = !!style.isItalic;
        // A real bold face replaces synthetic bold, like the browser picking an @font-face weight 700.
        // Text the bold face cannot cover falls back to system glyphs, which only synthetic bold thickens.
        const boldFont = style.isBold && style.boldFontPath && textInRanges(label.string, style.boldFontRanges)
            ? this.fontCache.get(style.boldFontPath)
            : null;
        label.isBold = !!style.isBold && !boldFont;
        const font = boldFont || (style.fontPath ? this.fontCache.get(style.fontPath) : null);
        if (font) label.font = font;
        // Cocos 3.8 的 TTF 預設模式不吃 spacingX，只有逐字快取（CHAR）走 bmfont 排版才會套用字距；
        // 樣式全部套完才切模式，避免中途的字型／顏色組合被重複計費（預約見 installCharAtlasGuard）
        label.cacheMode = isLetterSpacingVisible(style.letterSpacing, style.fontSize) ? Label.CacheMode.CHAR : Label.CacheMode.NONE;
    }
}

const charAtlasBudget = new LabelCharAtlasBudget();
// 引擎在同一事件清空字元圖集
director?.on?.('director_before_scene_launch', () => charAtlasBudget.reset());

/** 這些屬性一變，引擎就會把字以新組合另存一份到字元圖集；cacheMode 改成 CHAR 時也要預約 */
const GLYPH_KEY_PROPS = ['string', 'color', 'fontSize', 'outlineWidth', 'font', 'isBold', 'cacheMode'] as const;
let reservingCharCache = false;

/**
 * 字元圖集只增不減：執行期換字、換色、換字級、換描邊（資料回填、換池換色、縮字），以及 instantiate 複製出的標籤，
 * 都會另存字元。所以在 Label 原型統一攔截：處於 CHAR 模式的標籤每次變動或啟用，都用當下實際值從同一份預算預約；
 * 預約不到就退回一般模式：少字距、但字不會消失。
 */
function installCharAtlasGuard(): void {
    const proto = Label?.prototype as unknown as Record<string, unknown> | undefined;
    if (!proto) return;
    for (const key of GLYPH_KEY_PROPS) {
        const accessor = findAccessor(proto, key);
        if (!accessor?.get || !accessor.set) continue;
        const { get, set } = accessor;
        Object.defineProperty(proto, key, {
            configurable: true,
            enumerable: accessor.enumerable,
            get(this: Label) { return get.call(this); },
            set(this: Label, value: unknown) {
                // font／cacheMode 的設定器會強制即時排版，固定外框的標籤改成留到幀末刷新一次（PROG-2-9801）
                if (key === 'font' || key === 'cacheMode') runWithDeferredLayout(this, () => set.call(this, value));
                else set.call(this, value);
                reserveCharCache(this);
            },
        });
    }
    // 估算只能近似引擎的列式擺放：畫完若字元四邊形少於應有字數，表示圖集真的滿了，改回一般模式並停止再開 CHAR
    // 引擎每幀由 UIRendererManager 呼叫 updateRenderer() 重排髒掉的標籤（繼承自 UIRenderer）
    const updateRenderer = proto.updateRenderer as ((this: Label) => void) | undefined;
    if (typeof updateRenderer === 'function') {
        proto.updateRenderer = function (this: Label): void {
            updateRenderer.call(this);
            if (this.cacheMode !== Label.CacheMode.CHAR || this.overflow === Label.Overflow.CLAMP) return;
            const expected = (this.string || '').replace(/\s/g, '').length * 4;
            const drawn = (this as unknown as { renderData?: { vertexCount?: number } }).renderData?.vertexCount ?? expected;
            if (drawn < expected) {
                charAtlasBudget.exhaust();
                this.cacheMode = Label.CacheMode.NONE;
            }
        };
    }
    const onEnable = proto.onEnable as ((this: Label) => void) | undefined;
    if (typeof onEnable === 'function') {
        proto.onEnable = function (this: Label): void { reserveCharCache(this); onEnable.call(this); };
    }
}

function reserveCharCache(label: Label): void {
    if (reservingCharCache || label.cacheMode !== Label.CacheMode.CHAR) return;
    reservingCharCache = true;
    try {
        // 引擎依螢幕縮放（view.getScaleX）放大每格字元，高解析螢幕要用放大後的字級估面積
        const scale = Math.max(1, view?.getScaleX?.() || 1);
        const c = label.color;
        const styleKey = `${label.font?.uuid ?? ''}|${c.r},${c.g},${c.b},${c.a}|${label.isBold ? 1 : 0}|${label.outlineWidth ?? 0}`;
        if (!charAtlasBudget.reserve(label.string, label.fontSize * scale, styleKey, label.outlineWidth ?? 0)) {
            label.cacheMode = Label.CacheMode.NONE;
        }
    } finally {
        reservingCharCache = false;
    }
}

installCharAtlasGuard();

function findAccessor(proto: object | null, key: string): PropertyDescriptor | undefined {
    for (let p = proto; p; p = Object.getPrototypeOf(p)) {
        const d = Object.getOwnPropertyDescriptor(p, key);
        if (d) return d;
    }
    return undefined;
}

/** 範圍表排序合併後的快取（PROG-2-9800）：CJK 字型 unicode-range 有數千段，逐字線性掃描每個粗體字串都要跑一輪 */
const mergedRangesCache = new WeakMap<Array<[number, number]>, Array<[number, number]>>();

function mergedRanges(ranges: Array<[number, number]>): Array<[number, number]> {
    let merged = mergedRangesCache.get(ranges);
    if (merged) return merged;
    merged = [];
    for (const [start, end] of ranges.slice().sort((a, b) => a[0] - b[0])) {
        const last = merged[merged.length - 1];
        if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
        else merged.push([start, end]);
    }
    mergedRangesCache.set(ranges, merged);
    return merged;
}

function codeInRanges(code: number, merged: Array<[number, number]>): boolean {
    let low = 0;
    let high = merged.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        const [start, end] = merged[mid];
        if (code < start) high = mid - 1;
        else if (code > end) low = mid + 1;
        else return true;
    }
    return false;
}

function textInRanges(text: string, ranges?: Array<[number, number]>): boolean {
    if (!ranges) return true;
    const merged = mergedRanges(ranges);
    for (const ch of text || '') {
        if (!codeInRanges(ch.codePointAt(0) as number, merged)) return false;
    }
    return true;
}
