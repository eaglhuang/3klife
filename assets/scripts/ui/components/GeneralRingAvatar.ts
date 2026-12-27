// @spec-source → 內政新畫面設計（PROG-2-12384）
/**
 * GeneralRingAvatar — 共用「武將大頭＋彩圈」，內政主事格與選人列共用。
 *
 * 用法：const avatar = new GeneralRingAvatar(parent, 92); avatar.render({ generalId, tier, gain });
 * 節點只建一次，render 只換內容，適合放進會重複使用的列表格子。
 * 五級圈、底盤、空位、舉手圖示都在同一張 800×600 小圖集；只有最高級會轉亮點。
 *
 * Unity 對照：一個可重用的 Prefab 腳本，SetData() 換頭像與外框。
 */
import { Color, Label, Mask, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, Tween, tween, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import {
    GeneralRingTier, RING_CELL_SCALE, RING_COLORS, RING_FACE_SCALE, RING_FRAME, RING_GAIN_OFFSET, RING_SHEET_PATH, ringFrameRect, ringGainText,
} from '../core/GeneralRingAvatarModel';

export interface GeneralRingAvatarView {
    /** null 表示空位，畫「＋」 */
    generalId: string | null;
    tier: GeneralRingTier;
    /** 圈上的數字；generalId 為 null 時忽略 */
    gain: number;
    /** 圈上改寫別的字，例如縣令的「+34%」；空字串表示不寫數字，膠囊也不畫 */
    gainText?: string;
    /** 這位正在舉手 */
    raising?: boolean;
}

const SPIN_SECONDS = 5;
const HAND_SCALE = 0.36;

let _sheet: Promise<readonly SpriteFrame[]> | null = null;

/** 圖集只載一次並切成 11 格；載入失敗下次重試，畫面先沒有圈但不會壞 */
function loadRingFrames(): Promise<readonly SpriteFrame[]> {
    if (!_sheet) {
        _sheet = services().resource.loadSpriteFrame(RING_SHEET_PATH).then((source) => {
            const texture = source.texture as Texture2D;
            return Array.from({ length: RING_FRAME.pill + 1 }, (_, index) => {
                const cell = ringFrameRect(index);
                const frame = new SpriteFrame();
                // 先給貼圖再設範圍：設貼圖會把範圍重設成整張
                frame.texture = texture;
                frame.rect = new Rect(cell.x, cell.y, cell.width, cell.height);
                // 原始尺寸也要改成單格，否則不裁邊時會照整張圖的比例縮成一小點
                frame.originalSize = new Size(cell.width, cell.height);
                return frame;
            });
        });
        _sheet.catch(() => { _sheet = null; });
    }
    return _sheet;
}

export class GeneralRingAvatar {
    public readonly node: Node;
    private readonly _disc: Sprite;
    private readonly _mask: Node;
    private readonly _face: Sprite;
    private readonly _ring: Sprite;
    private readonly _sparkle: Sprite;
    private readonly _hand: Sprite;
    private readonly _pill: Sprite;
    private readonly _gain: Label;
    private _size = 0;
    private _tier: GeneralRingTier = 0;
    private _dim = false;
    private _seq = 0;
    private _shownId: string | null = null;

    constructor(parent: Node, size: number, name = 'GeneralRingAvatar') {
        this.node = new Node(name);
        this.node.layer = parent.layer;
        this.node.addComponent(UITransform);
        parent.addChild(this.node);
        this._disc = this._sprite('Disc', this.node);
        this._mask = this._child('Face', this.node);
        this._mask.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        this._face = this._sprite('Avatar', this._mask);
        this._sparkle = this._sprite('Sparkle', this.node);
        this._ring = this._sprite('Ring', this.node);
        this._pill = this._sprite('Pill', this.node);
        this._gain = this._child('Gain', this.node).addComponent(Label);
        this._gain.horizontalAlign = Label.HorizontalAlign.CENTER;
        this._gain.verticalAlign = Label.VerticalAlign.CENTER;
        this._gain.overflow = Label.Overflow.SHRINK;
        this._gain.enableWrapText = false;
        this._hand = this._sprite('Hand', this.node);
        this.resize(size);
    }

    /** size 是設計圖上的大頭尺寸（不含光暈） */
    public resize(size: number): void {
        if (size === this._size) return;
        this._size = size;
        this.node.getComponent(UITransform)!.setContentSize(size, size);
        const cell = size * RING_CELL_SCALE;
        for (const sprite of [this._disc, this._ring, this._sparkle, this._pill]) sprite.node.getComponent(UITransform)!.setContentSize(cell, cell);
        const face = size * RING_FACE_SCALE;
        this._mask.getComponent(UITransform)!.setContentSize(face, face);
        this._face.node.getComponent(UITransform)!.setContentSize(face, face);
        const hand = size * HAND_SCALE * RING_CELL_SCALE;
        this._hand.node.getComponent(UITransform)!.setContentSize(hand, hand);
        this._hand.node.setPosition(-size * 0.38, size * 0.38, 0);
        this._gain.node.setPosition(0, -size * RING_GAIN_OFFSET, 0);
        this._gain.node.getComponent(UITransform)!.setContentSize(size * 0.46, size * 0.19);
        this._gain.fontSize = Math.max(1, Math.round(size * 0.155));
        this._gain.lineHeight = Math.max(1, Math.round(size * 0.18));
        this._gain.isBold = true;
    }

    public render(view: Readonly<GeneralRingAvatarView>): void {
        const seq = ++this._seq;
        const id = view.generalId;
        const tier = id ? view.tier : 0;
        const showGain = !!id && tier > 0 && view.gainText !== '';
        this._gain.node.active = showGain;
        this._pill.node.active = showGain;
        this._tier = tier;
        this._gain.string = view.gainText ?? ringGainText(view.gain);
        this._gain.color = new Color().fromHEX(RING_COLORS[tier]);
        this._paint();
        this._hand.node.active = !!id && !!view.raising;
        this._spin(tier === 5);
        this._mask.active = !!id && id === this._shownId;
        void loadRingFrames().then((frames) => {
            if (!this.node.isValid || seq !== this._seq) return;
            this._ring.spriteFrame = frames[tier];
            this._disc.spriteFrame = frames[id ? RING_FRAME.disc : RING_FRAME.empty];
            this._sparkle.spriteFrame = frames[RING_FRAME.sparkle];
            this._hand.spriteFrame = frames[RING_FRAME.hand];
            this._pill.spriteFrame = frames[RING_FRAME.pill];
        }).catch(() => undefined);
        if (!id) {
            this._shownId = null;
            this._face.spriteFrame = null;
            dropBorrow(this._face.node);
        }
        if (!id || id === this._shownId) return;
        this._shownId = null;
        void borrowInto(this._face.node, () => borrowGeneralAvatar(id)).then((frame) => {
            // 列表格子會重複使用：已經換成別人就丟掉舊結果
            if (!frame || !this.node.isValid || seq !== this._seq) return;
            this._face.spriteFrame = frame;
            this._shownId = id;
            this._mask.active = true;
        }).catch(() => undefined);
    }

    /** 不能派的人變暗 */
    public setDim(dim: boolean): void {
        this._dim = dim;
        this._paint();
    }

    private _paint(): void {
        const color = this._dim ? new Color(120, 120, 120, 255) : Color.WHITE;
        for (const sprite of [this._disc, this._face, this._ring]) sprite.color = color;
        this._pill.color = new Color().fromHEX(RING_COLORS[this._tier]).multiply(color);
    }

    /** 收起時呼叫：停動畫並放開頭像，圖集留著共用 */
    public clear(): void {
        this._seq += 1;
        if (this.node.isValid === false) return;
        this._spin(false);
        this._shownId = null;
        this._face.spriteFrame = null;
        dropBorrow(this._face.node);
        this._mask.active = false;
    }

    private _spin(on: boolean): void {
        const node = this._sparkle.node;
        Tween.stopAllByTarget(node);
        node.active = on;
        if (!on) return;
        node.angle = 0;
        tween(node).by(SPIN_SECONDS, { angle: -360 }).repeatForever().start();
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _sprite(name: string, parent: Node): Sprite {
        const sprite = this._child(name, parent).addComponent(Sprite);
        // 鎖住尺寸，換圖時不會被撐成原圖大小，也不會被裁掉透明邊而縮圈
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        return sprite;
    }
}
