// @spec-source → 戰場右側 UI 重設計規格 §3.1 統一按鈕語彙；PROG-2-10133（B2）
/**
 * BattleButtonStyle — 戰場按鈕的統一外觀元件（四狀態、Tween、tint、縮字）
 *
 * 掛在任何一個戰場按鈕節點上，就會在它底下建出：
 *   Body（整顆按下時位移／禁用時降透明度）
 *     ├ BtnPlate  Graphics：外發光、下緣厚度、兩段漸層、內上緣高光、外框（顏色全走 BattleButtonTheme）
 *     ├ BtnIcon   Graphics：單色線稿圖示（BattleButtonIcons，顏色隨狀態變）
 *     └ 說明字    沿用版型原有 Label（adopt）或自建，Overflow.SHRINK 縮字
 * 四種狀態：一般／按下（下移 3px、陰影收掉、亮度 ×0.85）／禁用（去飽和＋降透明度，不吃點擊由呼叫端決定）／
 * 啟用中（金邊＋金色圖示＋外發光，給自動／委任／加速這類開關）。
 * 底板用既有金鈦／寶藍素材（kit.materials.titan）：主要鈕與啟用中＝金鈦，一般鈕＝寶藍；
 * 危險／紅色鈕、或素材載不到時，維持原本的 Graphics 繪製（缺圖由 PremiumKit 印一次）。
 *
 * Unity 對照：自訂 Selectable 的 ColorTint＋Animator 狀態機；主題＝ScriptableObject。
 */
import { _decorator, Color, Component, Graphics, JsonAsset, Label, Node, resources, Sprite, SpriteFrame, tween, Tween, UIOpacity, UITransform, v3, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { battleIconFramePath, battleIconSprite, BattleIconId, drawBattleIcon } from './BattleButtonIcons';
import { reportBattleAtlasMiss } from './BattleAtlasMiss';
import {
    BattleButtonState,
    BattleButtonTheme,
    BattleButtonVariant,
    BattleButtonVisual,
    captionWidth,
    centeredIconRow,
    DEFAULT_BATTLE_BUTTON_THEME,
    mergeBattleButtonTheme,
    parseHexColor,
    pickBattleButtonState,
    resolveBattleButtonVisual,
} from './BattleButtonTheme';
import { PremiumButton } from './PremiumButton';
import { PremiumKit, premiumSprite } from './PremiumKit';
import { battleButtonLook, materialInk, type BattleButtonLook, type BattleButtonMaterial, type MaterialSpec, type MaterialState } from '../core/MaterialPlateLogic';
import { premiumPlateFit } from '../core/PremiumKitLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { captureNodeOrigin, restoreNodeOrigin, type NodeOriginSnapshot } from './NodeOriginSnapshot';

const { ccclass } = _decorator;

/** 換上尊爵元件底板：glass＝輕透寶藍、primary＝金色主按鈕；null＝原本的 Graphics 底板 */
export type BattlePremiumSkin = 'primary' | 'glass' | null;
/** 金底上用深字，寶藍底上用白字 */
const SKIN_DARK = new Color(74, 44, 6, 255);
const SKIN_LIGHT = new Color(255, 255, 255, 255);

/** 主題資料檔（resources 相對路徑，不含副檔名）；沒有或格式不對就用內建預設 */
export const BATTLE_BUTTON_THEME_PATH = 'ui-spec/battle-button-theme';

export interface BattleButtonOptions {
    variant: BattleButtonVariant;
    /** 底板素材：預設金鈦／寶藍；porcelain＝白瓷次要鈕 */
    material?: BattleButtonMaterial;
    /** 單色線稿圖示；不給就只有文字 */
    icon?: BattleIconId;
    /** top：圖示在上、說明在下（頂欄功能鈕）；left：圖示在左（結束回合）；corner：小圖示在左上角（計謀、出陣）；center：只有圖示、置中（日誌 📋 小鈕） */
    iconLayout?: 'top' | 'left' | 'corner' | 'center';
    iconSize?: number;
    /** i18n key；語系切換時自動重寫文字。文字由外部動態組字時不要給 */
    captionKey?: string;
    /** 翻譯表還沒有這個 key 時顯示的繁中 */
    captionFallback?: string;
    /** 沿用版型已有的文字節點（會被搬進 Body 並改成縮字） */
    label?: Label | null;
    fontSize?: number;
    bold?: boolean;
    /** 可視底板相對觸控範圍的內縮（觸控範圍吃滿，可視底板較小） */
    insetX?: number;
    insetY?: number;
}

let sharedTheme: BattleButtonTheme = DEFAULT_BATTLE_BUTTON_THEME;
let themeRequest: Promise<void> | null = null;

/** 讀一次主題資料檔並套成共用主題；多顆按鈕共用同一次請求 */
function ensureThemeLoaded(): Promise<void> {
    if (themeRequest) return themeRequest;
    themeRequest = new Promise<void>((resolve) => {
        resources.load(BATTLE_BUTTON_THEME_PATH, JsonAsset, (err, asset) => {
            if (!err && asset) sharedTheme = mergeBattleButtonTheme(DEFAULT_BATTLE_BUTTON_THEME, asset.json);
            resolve();
        });
    });
    return themeRequest;
}

function rgba(c: readonly [number, number, number], a: number): Color {
    return new Color(c[0], c[1], c[2], a);
}

const plateState = (state: BattleButtonState): MaterialState => (state === 'active' ? 'normal' : state);

/**
 * 圖示圖框快取（打包圖集 ui/battle-atlas/icon_<id>_<size>）。undefined＝還沒載；null＝載入失敗，之後一律走 Graphics。
 * 與 PremiumKit 的素材快取一樣留到整個場次，不另外釋放。
 */
const iconFrames = new Map<string, SpriteFrame | null>();
const iconFrameLoads = new Map<string, Promise<void>>();

function ensureIconFrame(id: BattleIconId, size: number): Promise<void> {
    const key = battleIconFramePath(id, size);
    const pending = iconFrameLoads.get(key);
    if (pending) return pending;
    const load = services().resource.loadSpriteFrame(key)
        .then((frame) => {
            iconFrames.set(key, frame ?? null);
            if (!frame) reportBattleAtlasMiss(key);
        })
        .catch(() => {
            iconFrames.set(key, null);
            reportBattleAtlasMiss(key);
        });
    iconFrameLoads.set(key, load);
    return load;
}

@ccclass('BattleButtonStyle')
export class BattleButtonStyle extends Component {
    private _opts: BattleButtonOptions = { variant: 'secondary' };
    private _body: Node | null = null;
    private _plate: Graphics | null = null;
    private _iconGfx: Graphics | null = null;
    private _label: Label | null = null;
    private _bodyOpacity: UIOpacity | null = null;
    private _flags = { disabled: false, pressed: false, active: false };
    private _unsubLocale: (() => void) | null = null;
    private _lastState: BattleButtonState | null = null;
    private _iconSizeResolved = 30;
    private _skin: BattlePremiumSkin = null;
    private _art: Node | null = null;
    /** 金鈦／寶藍底板；_titanSpec 有值代表素材已經載到過，之後換狀態不必再閃一下舊底板 */
    private _titan: Sprite | null = null;
    private _titanSpec: MaterialSpec | null = null;
    private _titanSeq = 0;
    /** 被搬進 Body 的說明字原位（搬移前記下）；釋放時還原 */
    private _adopted: { node: Node; origin: NodeOriginSnapshot } | null = null;

    /** 在按鈕節點上掛外觀元件（重複呼叫只會更新選項） */
    public static attach(node: Node, opts: BattleButtonOptions): BattleButtonStyle {
        const style = node.getComponent(BattleButtonStyle) ?? node.addComponent(BattleButtonStyle);
        style.setup(opts);
        return style;
    }

    // ── 公開 API ─────────────────────────────────────────────

    /** 開關型：啟用中（金邊、金色圖示、外發光） */
    public setActive(active: boolean): void {
        if (this._flags.active === active) return;
        this._flags.active = active;
        this._refresh();
    }

    public isActive(): boolean { return this._flags.active; }

    /** 禁用外觀（去飽和＋降透明度）；是否真的擋點擊由呼叫端決定（計謀天氣禁用仍可點出說明 Toast） */
    public setDisabled(disabled: boolean): void {
        if (this._flags.disabled === disabled) return;
        this._flags.disabled = disabled;
        this._refresh();
    }

    public isDisabled(): boolean { return this._flags.disabled; }

    /** 只換底板與字色；點擊、停用、啟用中的行為都不變（啟用中顯示金色） */
    public setPremiumSkin(skin: BattlePremiumSkin): void {
        if (this._skin === skin) return;
        this._skin = skin;
        void PremiumKit.load().then((kit) => {
            // 元件載不到就留原本底板
            if (!kit || !this.isValid) return;
            this._refresh(true);
        });
        if (!skin) this._refresh(true);
    }

    public setVariant(variant: BattleButtonVariant): void {
        if (this._opts.variant === variant) return;
        this._opts = { ...this._opts, variant };
        this._refresh(true);
    }

    /** 按鈕節點尺寸被改過後重排（手機版面用）；選項不變 */
    public relayout(): void {
        this._layoutParts();
        this._refresh(true);
    }

    /** 只重擺圖示與說明字、不重畫底板；可每拍呼叫（尺寸沒變就沒有動作） */
    public syncParts(): void { this._layoutParts(); }

    /** 目前狀態（測試與除錯用） */
    public getState(): BattleButtonState { return pickBattleButtonState(this._flags); }

    /** 說明字 Label（沒有說明字時為 null） */
    public getLabel(): Label | null { return this._label; }

    /** 把被搬進來的說明字還原到原父節點、原本地座標與縮放，並解除對它的引用（重用前呼叫） */
    public releaseLabel(): void {
        if (!this._adopted) return;
        this._releaseAdopted();
        this._label = null;
    }

    private _releaseAdopted(): void {
        const adopted = this._adopted;
        if (!adopted) return;
        this._adopted = null;
        if (adopted.node.isValid) restoreNodeOrigin(adopted.node, adopted.origin);
    }

    // ── 生命週期 ─────────────────────────────────────────────

    protected onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
        this._unsubLocale?.();
        this._unsubLocale = null;
        if (this._body) Tween.stopAllByTarget(this._body);
    }

    // ── 建構 ─────────────────────────────────────────────────

    private setup(opts: BattleButtonOptions): void {
        this._opts = { ...opts };
        this._buildNodes();
        if (!this._unsubLocale) {
            this.node.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
            this.node.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
            this.node.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
            this._unsubLocale = services().i18n.onLocaleChanged(() => { this._applyCaption(); this._layoutParts(); });
        }
        this._applyCaption();
        this._layoutParts();
        this._refresh(true);
        void ensureThemeLoaded().then(() => { if (this.isValid) this._refresh(true); });
    }

    private _newChild(name: string, parent: Node): Node {
        const n = new Node(name);
        n.layer = this.node.layer;
        n.parent = parent;
        n.addComponent(UITransform);
        return n;
    }

    private _buildNodes(): void {
        if (!this._body) {
            this._body = this._newChild('BtnBody', this.node);
            this._bodyOpacity = this._body.addComponent(UIOpacity);
            const plateNode = this._newChild('BtnPlate', this._body);
            this._plate = plateNode.addComponent(Graphics);
        }
        const body = this._body;
        // 圖示
        if (this._opts.icon && !this._iconGfx) {
            const iconNode = this._newChild('BtnIcon', body);
            this._iconGfx = iconNode.addComponent(Graphics);
        }
        // 說明字：沿用版型的 Label，或在有 captionKey 時自建
        const adopt = this._opts.label ?? null;
        if (adopt && adopt !== this._label) {
            this._releaseAdopted();
            this._label = adopt;
            this._adopted = { node: adopt.node, origin: captureNodeOrigin(adopt.node) };
            adopt.node.setParent(body);
            const widget = adopt.node.getComponent(Widget);
            if (widget) widget.enabled = false;
        } else if (!this._label && this._opts.captionKey) {
            const node = this._newChild('BtnCaption', body);
            this._label = node.addComponent(Label);
            this._label.useSystemFont = true;
            const font = services().i18n.getFont('body');
            if (font) this._label.font = font;
        }
        if (this._label) {
            const label = this._label;
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = false;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.isBold = this._opts.bold === true;
            label.enableOutline = false;
        }
    }

    // ── 版面（可視底板、圖示、說明字位置）────────────────────

    private _geometry(): { px: number; py: number; pw: number; ph: number } {
        const ut = this.node.getComponent(UITransform)!;
        const w = ut.width, h = ut.height;
        const ix = this._opts.insetX ?? 0, iy = this._opts.insetY ?? 0;
        const thick = sharedTheme.thickness;
        return { px: -w / 2 + ix, py: -h / 2 + iy + thick, pw: w - ix * 2, ph: h - iy * 2 - thick };
    }

    private _layoutParts(): void {
        if (!this._body) return;
        const { px, py, pw, ph } = this._geometry();
        const cx = px + pw / 2, cy = py + ph / 2;
        const layout = this._opts.iconLayout ?? (this._opts.icon ? 'top' : undefined);
        const iconSize = this._opts.iconSize ?? (layout === 'corner' ? 16 : layout === 'left' ? 34 : 30);
        const fontSize = this._opts.fontSize ?? 22;
        let iconX = cx, iconY = cy;
        let capX = cx, capY = cy, capW = pw - 8, capH = Math.max(fontSize + 6, ph - 8);
        if (layout === 'top') {
            iconY = cy + ph * 0.2;
            capY = cy - ph * 0.27;
            capH = fontSize + 6;
        } else if (layout === 'left') {
            // 圖示與字合成一組放正中，字才不會偏右
            const row = centeredIconRow(pw, iconSize, captionWidth(this._label?.string ?? '', fontSize));
            iconX = cx + row.iconX;
            capX = cx + row.textX;
            capW = row.textW;
        } else if (layout === 'center') {
            // 只有圖示：落在可視底板正中
        } else if (layout === 'corner') {
            iconX = px + 8 + iconSize / 2;
            iconY = py + ph - 6 - iconSize / 2;
            // 文字（計謀有兩行）略往下讓出左上角圖示
            capY = cy - 5;
        }
        if (this._iconGfx) this._iconGfx.node.setPosition(iconX, iconY, 0);
        this._iconSizeResolved = iconSize;
        if (this._label) {
            const lt = this._label.node.getComponent(UITransform)!;
            lt.setAnchorPoint(0.5, 0.5);
            lt.setContentSize(Math.max(8, capW), capH);
            this._label.node.setPosition(capX, capY, 0);
            this._label.fontSize = fontSize;
            this._label.lineHeight = Math.round(fontSize * 1.15);
        }
    }

    private _applyCaption(): void {
        const key = this._opts.captionKey;
        if (key && this._label) this._label.string = services().i18n.tr(key, this._opts.captionFallback ?? key);
    }

    // ── 狀態與繪製 ───────────────────────────────────────────

    private _onTouchStart(): void {
        this._flags.pressed = true;
        this._refresh();
    }

    private _onTouchEnd(): void {
        this._flags.pressed = false;
        this._refresh();
    }

    private _refresh(force = false): void {
        if (!this._plate || !this._body) return;
        const state = pickBattleButtonState(this._flags);
        if (!force && state === this._lastState) return;
        const previous = this._lastState;
        this._lastState = state;
        let visual = resolveBattleButtonVisual(sharedTheme, this._opts.variant, state);
        const gold = this._skin === 'primary' || (this._skin !== null && this._flags.active);
        if (this._skin) {
            const ink = gold ? SKIN_DARK : SKIN_LIGHT;
            const rgb: [number, number, number] = [ink.r, ink.g, ink.b];
            visual = { ...visual, text: rgb, icon: rgb };
        }
        const look = battleButtonLook(this._opts.variant, this._skin, this._flags.active, this._opts.material);
        if (look && this._titanSpec) visual = this._inked(visual, this._titanSpec, look, state);
        else if (this._skin && this._art) this._plate.clear();
        else { if (this._plate) this._plate.enabled = true; this._drawPlate(visual); }
        this._dressTitan(look, state, gold, visual);
        this._paint(visual);
        if (this._bodyOpacity) this._bodyOpacity.opacity = Math.round(visual.opacity * 255);
        this._moveBody(visual.bodyOffsetY, previous !== null);
    }

    private _paint(visual: BattleButtonVisual): void {
        this._drawIcon(visual);
        if (this._label) this._label.color = rgba(visual.text, 255);
    }

    private _inked(visual: BattleButtonVisual, spec: MaterialSpec, look: BattleButtonLook, state: BattleButtonState): BattleButtonVisual {
        const hex = look.ink && state !== 'disabled' ? look.ink : materialInk(spec, look.art, plateState(state)).color;
        const rgb = parseHexColor(hex);
        return { ...visual, text: rgb, icon: rgb };
    }

    /** 換上金鈦／寶藍底板；沒有適用素材就回到原本的外觀 */
    private _dressTitan(look: BattleButtonLook | null, state: BattleButtonState, gold: boolean, visual: BattleButtonVisual): void {
        const seq = ++this._titanSeq;
        if (!look) {
            if (this._titan) this._titan.node.active = false;
            this._dressSkin(gold);
            return;
        }
        void PremiumKit.load().then(async (kit) => {
            const spec = kit?.material?.(look.material) ?? null;
            const frame = kit && spec ? await kit.materialFrame(look.material, look.art, plateState(state)) : null;
            if (seq !== this._titanSeq || !this.isValid || !this._body) return;
            if (!spec || !frame) {
                this._dressSkin(gold);
                return;
            }
            this._titanSpec = spec;
            const sprite = premiumSprite(this._body, 'BtnTitan');
            this._titan = sprite;
            sprite.node.active = true;
            sprite.node.setSiblingIndex(0);
            sprite.type = Sprite.Type.SLICED;
            sprite.spriteFrame = frame;
            sprite.color = rgba(parseHexColor(look.tint ?? '#FFFFFF'), 255);
            // Three-slice art: scale by height, unless that would squash the two end caps.
            const { px, py, pw, ph } = this._geometry();
            const height = ph + sharedTheme.thickness;
            const caps = frame.insetLeft + frame.insetRight;
            const scale = Math.min(height / Math.max(1, frame.originalSize.height), caps > 0 ? pw / caps : Infinity);
            sprite.node.getComponent(UITransform)!.setContentSize(pw / scale, height / scale);
            sprite.node.setScale(scale, scale, 1);
            sprite.node.setPosition(px + pw / 2, py - sharedTheme.thickness + height / 2, 0);
            if (this._art) this._art.active = false;
            if (this._plate) { this._plate.clear(); this._plate.enabled = false; }
            this._paint(this._inked(visual, spec, look, state));
        });
    }

    /** 元件底板放在 Body 最底層，按下時跟著位移、停用時跟著變淡 */
    private _dressSkin(gold: boolean): void {
        if (!this._skin) {
            if (this._art) this._art.active = false;
            return;
        }
        void PremiumKit.load().then((kit) => {
            if (!kit || !this.isValid || !this._skin || !this._body) return;
            if (!this._art) {
                this._art = this._newChild('BtnPremium', this._body);
                this._art.setSiblingIndex(0);
            }
            this._art.active = true;
            const { px, py, pw, ph } = this._geometry();
            const fit = premiumPlateFit(pw, ph, currentScreenCssScale());
            this._art.setPosition(px + pw / 2, py + ph / 2, 0);
            this._art.setScale(fit.scale, fit.scale, 1);
            PremiumButton.attach(this._art, {
                kind: gold ? 'primary' : 'secondary', style: 'glass', width: fit.width, height: fit.height, interactive: false,
            });
            this._plate?.clear();
        });
    }

    private _moveBody(offsetY: number, animated: boolean): void {
        const body = this._body!;
        Tween.stopAllByTarget(body);
        if (!animated) { body.setPosition(0, offsetY, 0); return; }
        tween(body).to(sharedTheme.pressTweenSec, { position: v3(0, offsetY, 0) }).start();
    }

    private _drawPlate(v: BattleButtonVisual): void {
        const g = this._plate!;
        const th = sharedTheme;
        const { px, py, pw, ph } = this._geometry();
        const r = Math.min(th.radius, ph / 2, pw / 2);
        g.clear();
        // 啟用中外發光：由內而外三圈漸淡
        if (v.glow) {
            const step = th.glowSpread / 3;
            g.lineWidth = step;
            for (let i = 1; i <= 3; i++) {
                g.strokeColor = rgba(v.glow, Math.round(90 / i));
                const grow = step * (i - 0.5);
                g.roundRect(px - grow, py - grow, pw + grow * 2, ph + grow * 2, r + grow);
                g.stroke();
            }
        }
        // 下緣厚度陰影
        if (v.thickness > 0) {
            g.fillColor = new Color(0, 0, 0, 170);
            g.roundRect(px, py - v.thickness, pw, ph, r);
            g.fill();
        }
        // 兩段漸層：下色打底，中段、上段由下往上疊
        const mid: [number, number, number] = [
            Math.round((v.top[0] + v.bottom[0]) / 2), Math.round((v.top[1] + v.bottom[1]) / 2), Math.round((v.top[2] + v.bottom[2]) / 2)];
        g.fillColor = rgba(v.bottom, 255);
        g.roundRect(px, py, pw, ph, r);
        g.fill();
        g.fillColor = rgba(mid, 255);
        g.roundRect(px, py + ph * 0.3, pw, ph * 0.7, r);
        g.fill();
        g.fillColor = rgba(v.top, 255);
        g.roundRect(px, py + ph * 0.62, pw, ph * 0.38, r);
        g.fill();
        // 內上緣金高光
        g.lineWidth = 1;
        g.strokeColor = rgba(v.highlight, 120);
        g.moveTo(px + r, py + ph - 2.5);
        g.lineTo(px + pw - r, py + ph - 2.5);
        g.stroke();
        // 銅金外框
        const bw = th.borderWidth;
        g.lineWidth = bw;
        g.strokeColor = rgba(v.border, 255);
        g.roundRect(px + bw / 2, py + bw / 2, pw - bw, ph - bw, Math.max(1, r - bw / 2));
        g.stroke();
    }

    private _drawIcon(v: BattleButtonVisual): void {
        const g = this._iconGfx;
        const id = this._opts.icon;
        if (!g || !id) return;
        // 有對應尺寸的預畫圖就用 Sprite（同圖集、可合批）；還沒載到或沒有該尺寸就留 Graphics
        const sprite = battleIconSprite(this._iconSizeResolved);
        if (sprite) {
            const frame = iconFrames.get(battleIconFramePath(id, sprite.ref));
            if (frame) {
                this._showIconSprite(g, frame, sprite.contentSize, v);
                return;
            }
            if (frame === undefined) {
                void ensureIconFrame(id, sprite.ref).then(() => { if (this.isValid) this._refresh(true); });
            }
        }
        this._showIconGraphics(g, id, v);
    }

    /** 圖示改用預畫好的 Sprite（內容邊長依參考尺寸等比換算；與 Graphics 版同一個中心） */
    private _showIconSprite(g: Graphics, frame: SpriteFrame, contentSize: number, v: BattleButtonVisual): void {
        g.enabled = false;
        const sprite = g.node.getComponent(Sprite) ?? g.node.addComponent(Sprite);
        sprite.enabled = true;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = Sprite.Type.SIMPLE;
        sprite.spriteFrame = frame;
        sprite.color = rgba(v.icon, 255);
        g.node.getComponent(UITransform)!.setContentSize(contentSize, contentSize);
    }

    private _showIconGraphics(g: Graphics, id: BattleIconId, v: BattleButtonVisual): void {
        const sprite = g.node.getComponent(Sprite);
        if (sprite) sprite.enabled = false;
        g.enabled = true;
        g.clear();
        // 手機版面把圖示放大兩三倍，線寬要跟著加粗，不然只剩髮絲線
        g.lineWidth = this._iconSizeResolved > 40 ? this._iconSizeResolved / 12 : 2.2;
        g.lineCap = Graphics.LineCap.ROUND;
        g.lineJoin = Graphics.LineJoin.ROUND;
        g.strokeColor = rgba(v.icon, 255);
        drawBattleIcon(g, id, this._iconSizeResolved);
        g.stroke();
    }
}
