// @spec-source → 頭像框 A 方牌共用元件草稿（總PM 派工 2026-12-23）
/**
 * AvatarFrame — A 方牌頭像框（共用元件，草稿）。
 *
 * 用法：const frame = new AvatarFrame(parent, 96); frame.render({ generalId, rarityTier, level, name });
 * 節點只建一次，render 只換內容。框色看 AvatarFrameModel；性別內框沿用 AvatarTalkHead 的顏色。
 * 等級數字放右下角；名字疊在頭像下緣，不佔版面。
 *
 * 注意：本檔未替換任何既有畫面；GeneralRingAvatar／GeneralNameTag 維持原樣。
 * 金與金發光在小尺寸的分辨度尚未目視確認。
 */
import { Color, Graphics, Label, Mask, Node, Sprite, UITransform } from 'cc';
import { loadGeneralAvatar } from '../core/GeneralAvatarLoader';
import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';
import {
    AvatarFrameStyle,
    avatarFrameLevelText,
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
    /** 名字，疊在頭像下緣；空字串或未給則不顯示 */
    name?: string | null;
}

/** 框線寬度、數字與名字大小都依頭像直徑比例算 */
const RING_RATIO = 0.07;
const FACE_RATIO = 0.8;
const GENDER_RING_RATIO = 0.035;
const LEVEL_FONT_RATIO = 0.22;
const NAME_FONT_RATIO = 0.16;
const RAINBOW_SEGMENTS = 6;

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
        this._level = this._labelChild('Level', Label.HorizontalAlign.RIGHT, Label.VerticalAlign.BOTTOM);
        this._name = this._labelChild('Name', Label.HorizontalAlign.CENTER, Label.VerticalAlign.CENTER);
        this.resize(size);
    }

    /** size 是頭像直徑（不含外層發光環） */
    public resize(size: number): void {
        if (size === this._size) return;
        this._size = size;
        this.node.getComponent(UITransform)!.setContentSize(size, size);
        const face = size * FACE_RATIO;
        this._mask.getComponent(UITransform)!.setContentSize(face, face);
        this._face.node.getComponent(UITransform)!.setContentSize(face, face);
        this._level.fontSize = Math.max(1, Math.round(size * LEVEL_FONT_RATIO));
        this._level.lineHeight = this._level.fontSize + 2;
        this._level.node.getComponent(UITransform)!.setContentSize(size * 0.4, size * 0.3);
        this._level.node.setPosition(size * 0.42, -size * 0.42, 0);
        this._name.fontSize = Math.max(1, Math.round(size * NAME_FONT_RATIO));
        this._name.lineHeight = this._name.fontSize + 2;
        this._name.node.getComponent(UITransform)!.setContentSize(size * 0.9, size * 0.24);
        this._name.node.setPosition(0, -size * 0.38, 0);
    }

    public render(view: Readonly<AvatarFrameView>): void {
        const seq = ++this._seq;
        const style = avatarFrameStyleOf(view.rarityTier);
        this._drawFrame(style, view.gender);
        this._level.string = avatarFrameLevelText(view.level);
        this._name.string = view.name ?? '';
        this._name.node.active = !!view.name;
        const id = view.generalId;
        this._mask.active = !!id && id === this._shownId;
        if (!id || id === this._shownId) return;
        this._shownId = null;
        void loadGeneralAvatar(id).then((frame) => {
            if (!frame || !this.node.isValid || seq !== this._seq) return;
            this._face.spriteFrame = frame;
            this._face.node.getComponent(UITransform)!.setContentSize(this._size * FACE_RATIO, this._size * FACE_RATIO);
            this._shownId = id;
            this._mask.active = true;
        }).catch(() => undefined);
    }

    /** 收起時呼叫：放開頭像，不影響共用資源 */
    public clear(): void {
        this._seq += 1;
        this._shownId = null;
        this._face.spriteFrame = null;
        this._mask.active = false;
    }

    private _drawFrame(style: AvatarFrameStyle, gender?: string | null): void {
        const g = this._frame;
        const size = this._size;
        const radius = size / 2;
        const ringWidth = Math.max(1, size * RING_RATIO);
        g.clear();
        if (style.glow) {
            // 外層發光環：比主框寬、顏色淺，小尺寸也看得出和金框不同
            const haloWidth = size * style.haloWidthRatio;
            g.lineWidth = haloWidth;
            g.strokeColor = new Color().fromHEX(style.haloHex);
            g.circle(0, 0, radius + ringWidth / 2 + haloWidth / 2);
            g.stroke();
        }
        g.lineWidth = ringWidth;
        const outer = radius + ringWidth / 2;
        if (style.kind === 'rainbow') {
            const step = (Math.PI * 2) / RAINBOW_SEGMENTS;
            for (let i = 0; i < RAINBOW_SEGMENTS; i++) {
                const hex = style.rainbowHex[i % style.rainbowHex.length];
                g.strokeColor = new Color().fromHEX(hex);
                g.moveTo(outer * Math.cos(i * step), outer * Math.sin(i * step));
                g.arc(0, 0, outer, i * step, (i + 1) * step, true);
                g.stroke();
            }
        } else {
            g.strokeColor = new Color().fromHEX(style.ringHex);
            g.circle(0, 0, outer);
            g.stroke();
        }
        // 性別內框：沿用既有顏色，畫在頭像與主框之間
        const genderColor = avatarTalkFrameColor(gender);
        g.lineWidth = Math.max(1, size * GENDER_RING_RATIO);
        g.strokeColor = new Color(genderColor.r, genderColor.g, genderColor.b, 255);
        g.circle(0, 0, size * FACE_RATIO / 2 + g.lineWidth / 2);
        g.stroke();
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _labelChild(name: string, h: Label.HorizontalAlign, v: Label.VerticalAlign): Label {
        const label = this._child(name, this.node).addComponent(Label);
        label.horizontalAlign = h;
        label.verticalAlign = v;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.isBold = true;
        return label;
    }
}
