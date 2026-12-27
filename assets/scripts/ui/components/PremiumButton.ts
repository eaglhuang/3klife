// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumButton — premium kit button, tab and price plate.
 * Attach to an empty node; it sizes the node (touch area >= 44 css px) and builds Plate + Caption.
 */
import { _decorator, Component, Label, Node, Sprite, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { currentScreenCssScale } from '../core/ReadableText';
import {
    estimateTextWidth, fitPremiumText, layoutPremiumPlate, layoutSquareIcon, normalizePremiumStyle, pickPremiumState,
    PremiumButtonKind, PremiumButtonState, PremiumStyle,
} from '../core/PremiumKitLogic';
import { premiumButtonSheenRole } from '../core/PremiumSheenLogic';
import { PremiumKit, premiumLabel, premiumSprite, premiumString, PremiumText, refreshPremiumFont } from './PremiumKit';
import { PremiumSheen } from './PremiumSheen';

const { ccclass } = _decorator;

export interface PremiumButtonOptions {
    kind: PremiumButtonKind;
    text?: PremiumText;
    /** Resources path of a sprite frame drawn above the text (square kind: icon plus optional short text). */
    icon?: string;
    /** Design units; omitted = the config css size, widened to reserve 1.5x the text width. */
    width?: number;
    height?: number;
    disabled?: boolean;
    selected?: boolean;
    /** 'glass' paints the secondary kind translucent (other kinds keep the premium look). Defaults to 'premium'. */
    style?: PremiumStyle;
    /** false = display only (a price tag): no touch handling. Defaults to true. */
    interactive?: boolean;
    /** false = no light sweep (tabs drawn with button art). Defaults to true. */
    sheen?: boolean;
    onClick?: () => void;
}

@ccclass('PremiumButton')
export class PremiumButton extends Component {
    private _opts: PremiumButtonOptions = { kind: 'primary' };
    private _flags = { disabled: false, pressed: false, selected: false };
    private _unsubLocale: (() => void) | null = null;
    private _listening = false;
    private _renderSeq = 0;
    private _sheenHeld = false;

    static attach(node: Node, options: PremiumButtonOptions): PremiumButton {
        const button = node.getComponent(PremiumButton) ?? node.addComponent(PremiumButton);
        button.setup(options);
        return button;
    }

    setup(options: PremiumButtonOptions): void {
        this._opts = { ...options };
        this._flags = { disabled: !!options.disabled, pressed: false, selected: !!options.selected };
        this._listen(options.interactive !== false);
        if (!this._unsubLocale) this._unsubLocale = services().i18n.onLocaleChanged(() => { void this.refresh(); });
        void this.refresh();
    }

    setText(text: PremiumText): void {
        this._opts = { ...this._opts, text };
        void this.refresh();
    }

    setDisabled(disabled: boolean): void {
        this._flags.disabled = disabled;
        this._flags.pressed = false;
        void this.refresh();
    }

    /** Tabs: the caller keeps exactly one selected. */
    setSelected(selected: boolean): void {
        this._flags.selected = selected;
        void this.refresh();
    }

    /** For dressed plates whose host node owns the touches: the light stops while held. */
    setSheenHeld(held: boolean): void {
        if (this._sheenHeld === held) return;
        this._sheenHeld = held;
        void this._applySheen();
    }

    get state(): PremiumButtonState { return pickPremiumState(this._flags); }

    /** Also call after a screen resize: sizes depend on the css scale. */
    async refresh(): Promise<void> {
        const seq = ++this._renderSeq;
        const kit = await PremiumKit.load();
        if (!kit || !this.isValid) return;
        const spec = kit.manifest.kit.buttons[this._opts.kind];
        // The glass style only changes the secondary kind; every other kind keeps its premium skin.
        const glass = normalizePremiumStyle(this._opts.style) === 'glass' && this._opts.kind === 'secondary';
        const skin = glass ? null : await kit.buttonSkin(spec.skin, spec.texture);
        if (!this.isValid) return;
        const icon = this._opts.icon ? await PremiumKit.loadIcon(this._opts.icon) : null;
        // A newer refresh owns the node.
        if (!this.isValid || seq !== this._renderSeq) return;

        const state = this.state;
        const tuning = kit.manifest.kit;
        const cssScale = currentScreenCssScale();
        const text = this._opts.text ? premiumString(this._opts.text) : '';
        // The disabled style only changes the color; the size stays the normal one.
        const fontCss = kit.resolver.getLabelStyle(spec.labels.normal)?.fontSize ?? tuning.minFontCssPx;
        const fontSize = Math.ceil(Math.max(fontCss, tuning.minFontCssPx) / cssScale);
        const layout = layoutPremiumPlate({
            spec,
            border: glass ? kit.manifest.kit.glass.secondary.border : kit.border(spec.skin),
            cssScale,
            minTouchCssPx: tuning.minTouchCssPx,
            textReserve: tuning.textReserve,
            textWidth: estimateTextWidth(text, fontSize),
            width: this._opts.width,
            height: this._opts.height,
        });
        (this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform))
            .setContentSize(layout.width, layout.height);

        const plate = premiumSprite(this.node, 'Plate');
        plate.type = spec.stretch ? Sprite.Type.SLICED : Sprite.Type.SIMPLE;
        if (glass) plate.spriteFrame = kit.glassFrame('secondary', state);
        else plate.spriteFrame = skin ? skin[state] ?? skin.normal : null;
        plate.node.getComponent(UITransform)!.setContentSize(layout.spriteWidth, layout.spriteHeight);
        plate.node.setScale(layout.scale, layout.scale, 1);

        const label = premiumLabel(this.node, 'Caption');
        refreshPremiumFont(label);
        kit.styleLabel(label, spec.labels[state]);
        const fit = fitPremiumText(text, layout.textWidth, fontSize, Math.ceil(tuning.minFontCssPx / cssScale));
        label.fontSize = fit.fontSize;
        label.lineHeight = Math.ceil(fit.fontSize * 1.15);
        label.enableWrapText = fit.wrap;
        label.overflow = fit.wrap ? Label.Overflow.CLAMP : Label.Overflow.SHRINK;
        label.string = text;
        // Two wrapped lines may use the whole plate height.
        const boxHeight = fit.wrap ? layout.height : Math.max(layout.textHeight, label.lineHeight);
        label.node.getComponent(UITransform)!.setContentSize(layout.textWidth, boxHeight);
        label.node.setPosition(layout.textX, layout.textY, 0);

        const iconNode = this.node.getChildByName('Icon');
        if (!icon) {
            if (iconNode) iconNode.active = false;
            return;
        }
        const iconLayout = layoutSquareIcon(layout.width, layout.height, text.length > 0);
        const iconSprite = premiumSprite(this.node, 'Icon');
        iconSprite.spriteFrame = icon;
        iconSprite.node.active = true;
        iconSprite.node.getComponent(UITransform)!.setContentSize(iconLayout.size, iconLayout.size);
        iconSprite.node.setPosition(0, iconLayout.y, 0);
        await this._applySheen();
    }

    /** Runs after the button is drawn, so a slow or failed material never hides it. */
    private async _applySheen(): Promise<void> {
        const kit = await PremiumKit.load();
        const sheen = kit ? await kit.sheen() : null;
        const plateNode = this.isValid ? this.node.getChildByName('Plate') : null;
        const plate = plateNode?.getComponent(Sprite);
        if (!kit || !sheen || !plateNode || !plate) return;

        const role = premiumButtonSheenRole(this._opts.kind, this.state, this._sheenHeld || this._opts.sheen === false);
        if (role) PremiumSheen.apply(plate, sheen.material, role);
        else PremiumSheen.clear(plate);

        const lit = role === 'main' || role === 'sub';
        const existing = this.node.getChildByName('Rim');
        if (!sheen.rim || (!lit && !existing)) {
            if (existing) existing.active = false;
            return;
        }
        // Same nine-slice layout as the plate, between the plate and the caption.
        const rim = premiumSprite(this.node, 'Rim');
        rim.node.active = lit;
        if (!lit) return;
        PremiumSheen.apply(rim, sheen.material, 'rim');
        const spec = kit.manifest.kit.buttons[this._opts.kind];
        const [top, right, bottom, left] = kit.border(spec.skin);
        sheen.rim.insetTop = top;
        sheen.rim.insetRight = right;
        sheen.rim.insetBottom = bottom;
        sheen.rim.insetLeft = left;
        rim.type = Sprite.Type.SLICED;
        rim.spriteFrame = sheen.rim;
        const size = plateNode.getComponent(UITransform)!;
        rim.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        rim.node.setScale(plateNode.scale);
        rim.node.setSiblingIndex(plateNode.getSiblingIndex() + 1);
    }

    protected onDestroy(): void {
        this._listen(false);
        this._unsubLocale?.();
        this._unsubLocale = null;
    }

    private _listen(on: boolean): void {
        if (on === this._listening) return;
        this._listening = on;
        const method = on ? 'on' : 'off';
        this.node[method](Node.EventType.TOUCH_START, this._onStart, this);
        this.node[method](Node.EventType.TOUCH_END, this._onEnd, this);
        this.node[method](Node.EventType.TOUCH_CANCEL, this._onCancel, this);
    }

    private _onStart(): void { this._press(true); }

    private _onCancel(): void { this._press(false); }

    private _onEnd(): void {
        const fire = !this._flags.disabled;
        this._press(false);
        if (fire) this._opts.onClick?.();
    }

    private _press(pressed: boolean): void {
        if (this._flags.disabled || this._flags.pressed === pressed) return;
        this._flags.pressed = pressed;
        void this.refresh();
    }
}
