// @spec-source → 頭像框 A 方牌共用元件草稿（總PM 派工 2026-12-23）
/**
 * AvatarFrame — A 方牌頭像框（共用元件，草稿）。
 *
 * 用法：const frame = new AvatarFrame(parent, 96); frame.render({ generalId, rarityTier, level, name, dim });
 * 節點只建一次，render 只換內容。所有色碼、透明度與比例都讀 AvatarFrameModel 的 AVATAR_FRAME_TABLE，本檔不寫死數值。
 *
 * - 框色：avatarFrameStyleOf（rarityTier 對應）；性別內框只畫女將，顏色沿用 AvatarTalkHead。
 * - 角落數字：白字、黑 70% 圓角小牌、深色描邊。名字開著時移到右上角，否則在右下角。框邊長小於門檻不顯示。
 *   等級 level 為 undefined、null、NaN、非整數、或 ≤ 0 時，整塊數字（底牌與文字）都不畫，絕不顯示「0」。此規則在元件內強制，所有畫面都適用。
 * - 名字：底部黑 60% 底條，預設開（nameOverlay），超過縮字不截斷。
 * - dim：整個元件亮度乘 dimBrightness，不改透明度。
 * - 互動：setTap 之後才會回應點擊。可點：按下縮到 pressScale，放開呼叫 onTap。
 *   變暗（不可點）：不縮放，放開呼叫 onBlocked（呼叫端負責顯示原因）。未設 setTap 的純展示不回應、不縮放。
 *   點擊區域至少 minHitPx × minHitPx。
 *
 * 注意：本檔未替換任何既有畫面；GeneralRingAvatar／GeneralNameTag 維持原樣。
 * 金與金發光在小尺寸的分辨度尚未目視確認。
 */
import { Color, Graphics, Label, Mask, Node, Sprite, UITransform } from 'cc';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';
import {
    AVATAR_FRAME_TABLE,
    AvatarFrameStyle,
    avatarFrameHitSizePx,
    avatarFrameLevelFontPx,
    avatarFrameLevelText,
    avatarFrameLevelVisible,
    avatarFrameShowsLevel,
    avatarFrameStyleOf,
} from '../core/AvatarFrameModel';

export interface AvatarFrameView {
    /** null 表示空位：不畫頭像，只留框 */
    generalId: string | null;
    /** GeneralDetailRarityTier；未給或未知時用銅框 */
    rarityTier?: string | null;
    /** 將階 0–5，超出範圍會夾住 */
    level?: number | null;
    /** 性別字串（沿用既有判斷：「女」「f」「female」為粉紅，其餘淺藍） */
    gender?: string | null;
    /** 名字，疊在頭像底部；空字串或未給則不顯示 */
    name?: string | null;
    /** 名字疊字開關；未給時用 AVATAR_FRAME_TABLE.name.defaultOverlay（預設開） */
    nameOverlay?: boolean | null;
    /** 變暗（不可點）：整個元件亮度乘 dimBrightness */
    dim?: boolean | null;
}

/** 點擊回呼。dim 時點擊走 onBlocked，呼叫端用來顯示原因提示。 */
export interface AvatarFrameTap {
    onTap: () => void;
    onBlocked: () => void;
}

const T = AVATAR_FRAME_TABLE;
const DIM_COLOR = new Color(
    Math.round(255 * T.dimBrightness), Math.round(255 * T.dimBrightness), Math.round(255 * T.dimBrightness), 255,
);

/** 逐通道乘 DIM_COLOR/255（即亮度 dimBrightness），回傳新 Color，不改原值。 */
function dimmed(c: Color): Color {
    const f = DIM_COLOR.r / 255;
    return new Color(Math.round(c.r * f), Math.round(c.g * f), Math.round(c.b * f), c.a);
}

/** 色碼 → Color；dim 時亮度乘 dimBrightness；alpha 0–1。 */
function shade(hex: string, dim: boolean, alpha = 1): Color {
    const c = new Color().fromHEX(hex);
    const out = dim ? dimmed(c) : c;
    out.a = Math.round(255 * alpha);
    return out;
}

/** 角落數字在框內的位置與字高（相對框中心，px）。 */
interface CornerLayout {
    showLevel: boolean;
    fontPx: number;
    cornerX: number;
    cornerY: number;
}

export class AvatarFrame {
    public readonly node: Node;
    private readonly _frame: Graphics;
    private readonly _mask: Node;
    private readonly _face: Sprite;
    private readonly _level: Label;
    private readonly _name: Label;
    private _size = 0;
    private _seq = 0;
    private _shownId: string | null = null;
    private _dim = false;
    private _tap: AvatarFrameTap | null = null;

    constructor(parent: Node, size: number, name = 'AvatarFrame') {
        this.node = new Node(name);
        this.node.layer = parent.layer;
        this.node.addComponent(UITransform);
        parent.addChild(this.node);
        this._frame = this._child('Frame', this.node).addComponent(Graphics);
        this._mask = this._child('Face', this.node);
        this._mask.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        this._face = this._child('Avatar', this._mask).addComponent(Sprite);
        this._face.sizeMode = Sprite.SizeMode.CUSTOM;
        this._face.trim = false;
        this._level = this._labelChild('Level', Label.HorizontalAlign.CENTER, Label.VerticalAlign.CENTER);
        this._name = this._labelChild('Name', Label.HorizontalAlign.CENTER, Label.VerticalAlign.CENTER);
        this.resize(size);
    }

    /** size 是頭像直徑（框邊長，不含外層發光環） */
    public resize(size: number): void {
        if (size === this._size) return;
        this._size = size;
        // 點擊區域：至少 minHitPx；視覺仍以中心對齊
        const hit = avatarFrameHitSizePx(size);
        this.node.getComponent(UITransform)!.setContentSize(hit, hit);
        const face = size * T.faceRatio;
        this._mask.getComponent(UITransform)!.setContentSize(face, face);
        this._face.node.getComponent(UITransform)!.setContentSize(face, face);
        this._level.enableOutline = true;
        this._level.outlineWidth = T.level.outlineWidthPx;
        this._name.fontSize = Math.max(1, Math.round(size * T.name.fontRatio));
        this._name.lineHeight = this._name.fontSize + 2;
        this._name.node.getComponent(UITransform)!.setContentSize(size * T.name.barWidthRatio, size * T.name.barHeightRatio);
        this._name.node.setPosition(0, size * T.name.barCenterY, 0);
    }

    public render(view: Readonly<AvatarFrameView>): void {
        const seq = ++this._seq;
        const dim = !!view.dim;
        this._dim = dim;
        const nameOn = !!view.name && (view.nameOverlay ?? T.name.defaultOverlay);
        const style = avatarFrameStyleOf(view.rarityTier);
        const layout = this._cornerLayout(nameOn, view.level);
        this._drawFrame(style, view.gender, dim, nameOn, layout);
        // 角落數字
        this._level.node.active = layout.showLevel;
        this._level.string = avatarFrameLevelText(view.level);
        this._level.fontSize = layout.fontPx;
        this._level.lineHeight = layout.fontPx + 2;
        this._level.color = shade(T.level.textHex, dim);
        this._level.outlineColor = shade(T.level.outlineHex, dim);
        this._level.node.getComponent(UITransform)!.setContentSize(layout.fontPx * T.level.badgeWidthEm, layout.fontPx * T.level.badgeHeightEm);
        this._level.node.setPosition(layout.cornerX, layout.cornerY, 0);
        // 名字底條
        this._name.string = view.name ?? '';
        this._name.color = shade(T.name.textHex, dim);
        this._name.node.active = nameOn;
        // 頭像
        this._face.color = shade('#ffffff', dim);
        const id = view.generalId;
        this._mask.active = !!id && id === this._shownId;
        if (!id) {
            this._shownId = null;
            this._face.spriteFrame = null;
            dropBorrow(this._face.node);
        }
        if (!id || id === this._shownId) return;
        this._shownId = null;
        void borrowInto(this._face.node, () => borrowGeneralAvatar(id, true, view.gender)).then((frame) => {
            if (!frame || !this.node.isValid || seq !== this._seq) return;
            this._face.spriteFrame = frame;
            this._face.node.getComponent(UITransform)!.setContentSize(this._size * T.faceRatio, this._size * T.faceRatio);
            this._shownId = id;
            this._mask.active = true;
        }).catch(() => undefined);
    }

    /**
     * 設定點擊。傳入 null 即為純展示（不回應點擊、不縮放）。
     * 可點：按下縮放、放開 onTap。變暗：放開 onBlocked，不縮放。
     */
    public setTap(tap: AvatarFrameTap | null): void {
        this.node.off(Node.EventType.TOUCH_START, this._onPressStart, this);
        this.node.off(Node.EventType.TOUCH_END, this._onPressEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this._onPressCancel, this);
        this._tap = tap;
        this._setPressScale(false);
        if (!tap) return;
        this.node.on(Node.EventType.TOUCH_START, this._onPressStart, this);
        this.node.on(Node.EventType.TOUCH_END, this._onPressEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this._onPressCancel, this);
    }

    /** 收起時呼叫：放開頭像與點擊，不影響共用資源 */
    public clear(): void {
        this._seq += 1;
        this._shownId = null;
        this._face.spriteFrame = null;
        dropBorrow(this._face.node);
        this._mask.active = false;
        this.setTap(null);
    }

    private _onPressStart(): void {
        if (this._tap && !this._dim) this._setPressScale(true);
    }

    private _onPressEnd(): void {
        const tap = this._tap;
        if (!tap) return;
        this._setPressScale(false);
        if (this._dim) tap.onBlocked();
        else tap.onTap();
    }

    private _onPressCancel(): void {
        this._setPressScale(false);
    }

    private _setPressScale(pressed: boolean): void {
        const s = pressed ? T.pressScale : 1;
        this.node.setScale(s, s, 1);
    }

    /**
     * 角落數字位置：名字開著放右上，否則右下；字高依框邊長，最小字高。
     * 等級無效（undefined／null／NaN／非整數／≤0）或框太小時，整塊數字不畫（showLevel 為 false）。
     */
    private _cornerLayout(nameOn: boolean, level: number | null | undefined): CornerLayout {
        const size = this._size;
        return {
            showLevel: avatarFrameShowsLevel(size) && avatarFrameLevelVisible(level),
            fontPx: avatarFrameLevelFontPx(size),
            cornerX: size * T.level.cornerX,
            cornerY: size * (nameOn ? T.level.cornerYTop : T.level.cornerYBottom),
        };
    }

    private _drawFrame(style: AvatarFrameStyle, gender: string | null | undefined, dim: boolean, nameOn: boolean, layout: CornerLayout): void {
        const g = this._frame;
        const size = this._size;
        const radius = size / 2;
        const ringWidth = Math.max(1, size * T.ringRatio);
        g.clear();
        if (style.glow) {
            // 外層發光環：比主框寬、顏色淺，小尺寸也看得出和金框不同
            const haloWidth = size * style.haloWidthRatio;
            g.lineWidth = haloWidth;
            g.strokeColor = shade(style.haloHex, dim);
            g.circle(0, 0, radius + ringWidth / 2 + haloWidth / 2);
            g.stroke();
        }
        g.lineWidth = ringWidth;
        const outer = radius + ringWidth / 2;
        if (style.kind === 'rainbow') {
            const step = (Math.PI * 2) / T.rainbowSegments;
            for (let i = 0; i < T.rainbowSegments; i++) {
                const hex = style.rainbowHex[i % style.rainbowHex.length];
                g.strokeColor = shade(hex, dim);
                g.moveTo(outer * Math.cos(i * step), outer * Math.sin(i * step));
                g.arc(0, 0, outer, i * step, (i + 1) * step, true);
                g.stroke();
            }
        } else {
            g.strokeColor = shade(style.ringHex, dim);
            g.circle(0, 0, outer);
            g.stroke();
        }
        // 性別內框：只有女將畫粉紅細線（男將的藍線拿掉，讓臉放大）
        const genderColor = avatarTalkFrameColor(gender);
        if (genderColor !== avatarTalkFrameColor(null)) {
            g.lineWidth = Math.max(1, size * T.genderRingRatio);
            const gc = new Color(genderColor.r, genderColor.g, genderColor.b, 255);
            g.strokeColor = dim ? dimmed(gc) : gc;
            g.circle(0, 0, size * T.faceRatio / 2 + g.lineWidth / 2);
            g.stroke();
        }
        // 名字底條：黑 60%，圓角，底部
        if (nameOn) {
            const w = size * T.name.barWidthRatio;
            const h = size * T.name.barHeightRatio;
            g.fillColor = shade(T.name.barHex, dim, T.name.barAlpha);
            g.roundRect(-w / 2, size * T.name.barCenterY - h / 2, w, h, h / 2);
            g.fill();
        }
        // 角落數字小牌：黑 70% 圓角，放在角落中心
        if (layout.showLevel) {
            const fp = layout.fontPx;
            const bw = fp * T.level.badgeWidthEm;
            const bh = fp * T.level.badgeHeightEm;
            g.fillColor = shade(T.level.badgeHex, dim, T.level.badgeAlpha);
            g.roundRect(layout.cornerX - bw / 2, layout.cornerY - bh / 2, bw, bh, fp * T.level.badgeRadiusEm);
            g.fill();
        }
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _labelChild(name: string, h: number, v: number): Label {
        const label = this._child(name, this.node).addComponent(Label);
        label.horizontalAlign = h;
        label.verticalAlign = v;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.isBold = true;
        return label;
    }
}
