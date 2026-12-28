import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md
/**
 * UISkinResolver — Skin Slot 解析器
 *
 * 將 skin manifest 中的 slot 名稱（如 "general.header.bg"）
 * 解析為實際的 SpriteFrame、LabelStyle 或 ButtonSkin。
 *
 * 當美術替換 PNG 時，只要檔案路徑不變，此模組自動取得新圖。
 * Auto Atlas 打包時會自動將散圖合成大圖，runtime 透路徑載入即可。
 *
 * Unity 對照：SpriteAtlas.GetSprite + Theme.Resolve
 */
import { _decorator, SpriteFrame, Color, resources } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { loadLiteArt } from '../../core/systems/GeneralArtPaths';
import type { UISkinManifest, SkinSlot, SkinLabelSlot, SkinButtonSlot } from './UISpecTypes';
import { loadSkinFrameViaAtlas, loadPreferLiteSkinFrame, UI_ATLAS_SKIN_RESOLVER_ENABLED } from './SkinAtlasLookup';
import { lookupUiAtlasSpriteFrame } from '../life/UiAtlasImage';

export { UI_ATLAS_SKIN_RESOLVER_ENABLED };

function loadSkinSpriteFrame(path: string): Promise<SpriteFrame | null> {
    return loadSkinFrameViaAtlas<SpriteFrame>(
        path,
        (p) => services().resource.loadSpriteFrame(p),
        lookupUiAtlasSpriteFrame,
    );
}

const { ccclass } = _decorator;

/** 解析後的文字樣式（可直接套用於 Label） */
export interface ResolvedLabelStyle {
    fontSize: number;
    lineHeight: number;
    color: Color;
    isBold: boolean;
    isItalic: boolean;
    letterSpacing: number;
    horizontalAlign: number;   // Label.HorizontalAlign 的數值
    verticalAlign: number;     // Label.VerticalAlign 的數值
    /** skin 有明寫對齊才為 true；未寫時由建置端依情境給預設 */
    alignExplicit?: { horizontal: boolean; vertical: boolean };
    overflow: number;          // Label.Overflow 的數值
    outlineColor?: Color;
    outlineWidth?: number;
    /** R-11: 原生 Label shadow（converter 由 CSS text-shadow 預先解析）。 */
    shadow?: {
        color: Color;
        offsetX: number;
        offsetY: number;
        blur: number;
    };
    /** 字型資源路徑（Bundle 內，空 = 系統預設字型） */
    fontPath?: string;
    /** Real bold face for fontPath (typography.boldFonts); used instead of synthetic bold. */
    boldFontPath?: string;
    /** Code point ranges the bold face covers (CSS unicode-range); text outside keeps synthetic bold. */
    boldFontRanges?: Array<[number, number]>;
}

/** 解析後的按鈕皮膚 */
export interface ResolvedButtonSkin {
    normal: SpriteFrame | null;
    pressed: SpriteFrame | null;
    hover: SpriteFrame | null;
    disabled: SpriteFrame | null;
    selected: SpriteFrame | null;
    border?: [number, number, number, number];
}

/** 有縮小版就用，否則 null */
function loadLiteFrame(path: string): Promise<SpriteFrame | null> {
    return loadLiteArt(
        path,
        (lite) => !!resources.getInfoWithPath?.(`${lite}/spriteFrame`, SpriteFrame),
        async (lite) => {
            const frame = await services().resource.loadSpriteFrame(lite);
            return frame?.texture ? frame : null;
        },
    );
}

@ccclass('UISkinResolver')
export class UISkinResolver {

    private _manifest: UISkinManifest | null = null;
    private _spriteCache = new Map<string, SpriteFrame | null>();
    private _tokens: any = null;

    /** 設定當前使用的 skin manifest */
    setManifest(manifest: UISkinManifest, tokens: any = null): void {
        this._manifest = manifest;
        this._tokens = tokens || { colors: {} }; // 確保 tokens 與 colors 不會是 undefined
        this._spriteCache.clear();
    }

    /**
     * 追加 slot（同一畫面的配色變體用；不清快取，原有 slot 不受影響）。
     * Unity 對照：在既有 Theme 上加一組 Override 樣式。
     */
    registerSlots(slots: Record<string, SkinSlot>): void {
        if (!this._manifest) return;
        Object.assign(this._manifest.slots, slots);
    }

    /** 取得 slot 定義（原始 JSON 數據） */
    getSlot(slotId: string): SkinSlot | null {
        return this._manifest?.slots[slotId] ?? null;
    }

    /**
     * 解析 SpriteFrame
     * 若 slot 不存在或載入失敗，回傳 null（由呼叫端決定 fallback）
     */
    async getSpriteFrame(slotId: string): Promise<SpriteFrame | null> {
        if (this._spriteCache.has(slotId)) {
            return this._spriteCache.get(slotId)!;
        }

        const slot = this.getSlot(slotId);
        if (!slot || slot.kind === 'label-style') return null;

        const path = slot.kind === 'sprite-frame' ? slot.path : (slot as SkinButtonSlot).normal;
        if (!path) return null;

        // preferLite: lite first; atlas only if a lite-size sheet exists (none yet), else direct
        const preferLite = slot.kind === 'sprite-frame' && !!slot.preferLite;

        try {
            const frame = preferLite
                ? await loadPreferLiteSkinFrame<SpriteFrame>(path, loadLiteFrame, (p) => services().resource.loadSpriteFrame(p), lookupUiAtlasSpriteFrame)
                : await loadSkinSpriteFrame(path);
            // 防禦：瀏覽器模式下 SpriteFrame 可能載入成功但內部 texture 為 null，
            // 直接賦給 Sprite 會導致 _applySpriteSize 存取 texture.width 崩潰
            if (!frame || !frame.texture) {
                UCUFLogger.warn(LogCategory.UI, `[UISkinResolver] SpriteFrame texture 無效: ${slotId} → ${path}`);
                this._spriteCache.set(slotId, null);
                return null;
            }
            this._spriteCache.set(slotId, frame);
            return frame;
        } catch (e) {
            if (path.startsWith('ui-spec/placeholders/')) {
                UCUFLogger.info(LogCategory.UI, `[UISkinResolver] placeholder SpriteFrame 缺失，沿用呼叫端 fallback: ${slotId} → ${path}`);
            } else {
                UCUFLogger.warn(LogCategory.UI, `[UISkinResolver] 載入 SpriteFrame 失敗: ${slotId} → ${path}`, e);
            }
            this._spriteCache.set(slotId, null);
            return null;
        }
    }

    /**
     * 解析 LabelStyle
     * 將 JSON 定義轉換為可直接套用的 ResolvedLabelStyle
     */
    getLabelStyle(slotId: string): ResolvedLabelStyle | null {
        const slot = this.getSlot(slotId);
        if (!slot || slot.kind !== 'label-style') return null;

        const s = slot as SkinLabelSlot;
        const preset = s.style ? this._resolveTypographyPreset(s.style) : null;
        const fontSize = s.fontSize ?? preset?.fontSize;
        if (!fontSize) {
            return null;
        }

        const lineHeight = s.lineHeight ?? preset?.lineHeight ?? Math.ceil(fontSize * 1.4);
        const outlineWidth = s.outlineWidth ?? preset?.outlineWidth;
        const outlineColor = s.outlineColor ?? preset?.outlineColor;

        return {
            fontSize,
            lineHeight,
            color: this.resolveColor(s.color),
            isBold: s.isBold ?? preset?.fontWeight === 'bold',
            isItalic: !!s.isItalic,
            letterSpacing: typeof s.letterSpacing === 'number' && !Number.isNaN(s.letterSpacing) ? s.letterSpacing : 0,
            horizontalAlign: this._parseHAlign(s.horizontalAlign),
            verticalAlign: this._parseVAlign(s.verticalAlign),
            alignExplicit: { horizontal: s.horizontalAlign !== undefined, vertical: s.verticalAlign !== undefined },
            overflow: this._parseOverflow(s.overflow),
            outlineColor: outlineColor ? this.resolveColor(outlineColor) : undefined,
            outlineWidth,
            shadow: s.shadow ? {
                color: this.resolveColor(s.shadow.color),
                offsetX: s.shadow.offsetX || 0,
                offsetY: s.shadow.offsetY || 0,
                blur: s.shadow.blur || 0,
            } : undefined,
            fontPath: s.font ?? this._resolveFontPathFromStyle(s.style, preset),
            ...this._resolveBoldFont(s.font ?? this._resolveFontPathFromStyle(s.style, preset)),
        };
    }

    /**
     * 解析 ButtonSkin（含所有狀態圖）
     */
    async getButtonSkin(slotId: string): Promise<ResolvedButtonSkin | null> {
        const slot = this.getSlot(slotId);
        if (!slot || slot.kind !== 'button-skin') return null;

        const s = slot as SkinButtonSlot;

        const loadFrame = async (path: string | undefined): Promise<SpriteFrame | null> => {
            if (!path) return null;
            try {
                const frame = await loadSkinSpriteFrame(path);
                return (frame && frame.texture) ? frame : null;
            } catch {
                return null;
            }
        };

        const [normal, pressed, hover, disabled, selected] = await Promise.all([
            loadFrame(s.normal),
            loadFrame(s.pressed),
            loadFrame(s.hover),
            loadFrame(s.disabled),
            loadFrame(s.selected),
        ]);

        return { normal, pressed, hover, disabled, selected, border: s.border };
    }

    // ── 輔助解析 ────────────────────────────────────────────────

    /** Hex 字串或 Token → cc.Color */
    public resolveColor(hex: string): Color {
        if (!hex) return Color.WHITE;
        if (hex.startsWith('#')) {
            // 直接是色碼，跳過 Token 檢查
        } else if (this._tokens && this._tokens.colors && this._tokens.colors[hex]) {
            hex = this._tokens.colors[hex];
        }
        
        // 確保 hex 是有效色碼
        if (!hex.startsWith('#')) {
            // token 名稱無法解析（tokens 未初始化或 key 不存在），回傳透明 fallback 而非誤解析為怪色
            UCUFLogger.warn(LogCategory.UI, `[UISkinResolver] resolveColor: token "${hex}" 未找到（tokens loaded: ${!!this._tokens}），使用透明 fallback`);
            return new Color(0, 0, 0, 0);
        }

        const cleanHex = hex.replace('#', '');
        if (cleanHex.length < 6) return Color.WHITE;

        const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
        const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
        const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
        const a = cleanHex.length >= 8 ? parseInt(cleanHex.substring(6, 8), 16) : 255;
        return new Color(r, g, b, a);
    }

    private _parseHAlign(align?: string): number {
        switch (align) {
            case 'CENTER': return 1;
            case 'RIGHT':  return 2;
            default:       return 0; // LEFT
        }
    }

    private _parseVAlign(align?: string): number {
        switch (align) {
            case 'CENTER': return 1;
            case 'BOTTOM': return 2;
            default:       return 0; // TOP
        }
    }

    private _parseOverflow(overflow?: string): number {
        switch (overflow?.toUpperCase()) {
            case 'NONE':          return 0; // Label.Overflow.NONE — 僅在明確指定時啟用
            case 'CLAMP':         return 1;
            case 'SHRINK':        return 2;
            case 'RESIZE_HEIGHT': return 3;
            default:              return 2; // SHRINK — 未指定時預設自動縮小，防止文字溢出
        }
    }

    private _resolveTypographyPreset(style?: string): Record<string, any> | null {
        if (!style) {
            return null;
        }

        const typography = this._tokens?.typography;
        if (!typography || typeof typography !== 'object') {
            return null;
        }

        const preset = typography[style];
        if (!preset || typeof preset !== 'object') {
            return null;
        }

        return preset as Record<string, any>;
    }

    /** Bold face registered for a font path in typography.boldFonts, if any. */
    resolveBoldFontPath(fontPath?: string): string | undefined {
        return this._resolveBoldFont(fontPath).boldFontPath;
    }

    private _resolveBoldFont(fontPath?: string): { boldFontPath?: string; boldFontRanges?: Array<[number, number]> } {
        const boldFonts = this._tokens?.typography?.boldFonts;
        if (!fontPath || !boldFonts || typeof boldFonts !== 'object') return {};
        const entry = (boldFonts as Record<string, any>)[fontPath];
        if (typeof entry === 'string' && entry) return { boldFontPath: entry };
        if (!entry || typeof entry.path !== 'string' || !entry.path) return {};
        return { boldFontPath: entry.path, boldFontRanges: parseUnicodeRange(entry.unicodeRange) };
    }

    private _resolveFontPathFromStyle(style?: string, preset?: Record<string, any> | null): string | undefined {
        if (preset?.font && typeof preset.font === 'string') {
            return preset.font;
        }

        const typography = this._tokens?.typography;
        if (!style || !typography || typeof typography !== 'object') {
            return undefined;
        }

        if (style.startsWith('headline')) {
            return typography.headlineFont;
        }
        if (style.startsWith('body')) {
            return typography.bodyFont;
        }
        if (style.startsWith('label')) {
            return typography.labelFont;
        }
        return undefined;
    }

    /** 清除 sprite 快取 */
    clearCache(): void {
        this._spriteCache.clear();
    }

    /**
     * 並行預載一批 slot 的 SpriteFrame，填入 _spriteCache。
     * 應在 buildScreen() 前呼叫（如 CompositePanel.mount()），
     * 讓後續 getSpriteFrame() 直接命中快取而不阻塞節點建構。
     *
     * @param slotIds 要預載的 slot id 清單（通常是 Object.keys(skin.slots)）
     *
     * Unity 對照：AssetBundle.LoadAllAssetsAsync<Sprite>()
     */
    async preloadSlots(slotIds: string[]): Promise<void> {
        await Promise.all(slotIds.map(id => this.getSpriteFrame(id)));
    }
}

/** Parsed unicode-range cache (PROG-2-9800): the string has thousands of CJK ranges and was re-parsed on every style resolve. */
const unicodeRangeCache = new Map<string, Array<[number, number]>>();

/** "U+0020-007E,U+00A0" -> [[0x20,0x7e],[0xa0,0xa0]]; undefined when absent (covers everything). */
function parseUnicodeRange(value: unknown): Array<[number, number]> | undefined {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    const cached = unicodeRangeCache.get(value);
    if (cached) return cached;
    const ranges: Array<[number, number]> = [];
    for (const part of value.split(',')) {
        const match = part.trim().match(/^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i);
        if (!match) continue;
        const start = parseInt(match[1], 16);
        ranges.push([start, match[2] ? parseInt(match[2], 16) : start]);
    }
    unicodeRangeCache.set(value, ranges);
    return ranges;
}
