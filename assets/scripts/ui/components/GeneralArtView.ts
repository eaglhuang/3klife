// @spec-source → 使用者裁定 2026-12-25（全遊戲只有一套武將圖讀取器）；規格-武將圖統一讀取器-1225
/**
 * GeneralArtView — 掛在節點上的共用武將圖元件。show(id, kind) 就會載圖、置中、缺圖顯示剪影＋名字。
 *
 * 圖依節點的 UITransform 大小等比置中放入；節點銷毀時歸還圖。
 * kind='bust' 沒有半身圖時：同一人全身立繪只露上半身（遮罩＋位移）→ 頭像 → 剪影＋名字。
 * Unity 對照：一個可重用的 Image Prefab，SetData(id, kind) 換圖，OnDestroy 卸載。
 */
import { _decorator, Color, Component, Label, Mask, Node, Sprite, UITransform } from 'cc';
import { battleGeneralDisplayName } from '../../battle/shared/BattleLogLabel';
import { battleTr } from '../../core/managers/BattleTr';
import { placeBustFromFull, type BustHint } from '../../core/systems/GeneralBustCrop';
import {
    GeneralArt, GeneralArtSlot, bustHintOf, loadViewArt, type GeneralArtKind, type GeneralArtOptions,
} from '../core/GeneralArt';

const { ccclass } = _decorator;

/** 暫代像名字的字級：節點寬的比例，限制在可讀範圍 */
const NAME_FONT_RATIO = 0.16;
const NAME_FONT_MIN = 14;
const NAME_FONT_MAX = 36;

@ccclass('GeneralArtView')
export class GeneralArtView extends Component {
    private _slot = new GeneralArtSlot({
        load: (id, kind, opts) => loadViewArt(GeneralArt, id, kind, opts),
        release: (result) => GeneralArt.release(result),
    });
    private _clip: Mask | null = null;
    private _art: Sprite | null = null;
    private _nameLabel: Label | null = null;
    private _shownKey = '';
    private _hint: BustHint | null = null;

    /** 目前顯示中的原圖尺寸；沒有圖回 null（要自己決定框大小、例如腳貼底的版面用） */
    get sourceSize(): { width: number; height: number } | null {
        const size = this._art?.node.active ? this._art.spriteFrame?.originalSize : null;
        return size ? { width: size.width, height: size.height } : null;
    }

    /** 節點尺寸改了之後重新置放（不重載） */
    refit(): void {
        if (this._art?.spriteFrame) this._fit(this._art, this._hint);
        if (this._nameLabel) this._placeName(this._nameLabel);
    }

    async show(id: string, kind: GeneralArtKind, opts?: GeneralArtOptions): Promise<void> {
        const key = `${id}|${kind}`;
        // 換人的瞬間先藏舊圖，避免載入中顯示成上一位
        if (key !== this._shownKey) this._hide();
        this._shownKey = key;
        const result = await this._slot.request(id, kind, opts);
        if (!result || !this.node?.isValid) return;
        const crop = kind === 'bust' && result.sourceKind === 'full';
        const hint = crop ? await bustHintOf(id) : null;
        if (!this.node?.isValid || this._shownKey !== key) return;
        const art = this._ensureArt();
        art.spriteFrame = result.frame;
        art.node.active = !!result.frame;
        this._hint = hint;
        this._fit(art, hint);
        if (!result.isPlaceholder) {
            if (this._nameLabel) this._nameLabel.node.active = false;
            return;
        }
        const rawName = await GeneralArt.rawName(id);
        if (!this.node?.isValid || this._shownKey !== key) return;
        const label = this._ensureName();
        label.string = battleGeneralDisplayName(id, rawName, battleTr);
        label.node.active = true;
    }

    /** 清空（空格子）並歸還圖。 */
    clear(): void {
        this._shownKey = '';
        this._slot.clear();
        this._hide();
    }

    protected onDestroy(): void {
        this._shownKey = '';
        this._slot.clear();
    }

    private _hide(): void {
        if (this._art) {
            this._art.spriteFrame = null;
            this._art.node.active = false;
        }
        if (this._nameLabel) this._nameLabel.node.active = false;
    }

    private _child(name: string): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        this.node.addChild(node);
        return node;
    }

    private _ensureArt(): Sprite {
        if (!this._art) {
            const clip = this._child('GeneralArtClip');
            this._clip = clip.addComponent(Mask);
            this._clip.type = Mask.Type.GRAPHICS_RECT;
            // 名字要蓋在圖上面
            clip.setSiblingIndex(0);
            const art = new Node('GeneralArt');
            art.layer = this.node.layer;
            art.addComponent(UITransform);
            clip.addChild(art);
            this._art = art.addComponent(Sprite);
            this._art.sizeMode = Sprite.SizeMode.CUSTOM;
            // 尺寸以原圖（含透明邊）計算，對準資料才會準
            this._art.trim = false;
        }
        return this._art;
    }

    private _ensureName(): Label {
        if (!this._nameLabel) {
            const label = this._child('GeneralArtName').addComponent(Label);
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = false;
            label.enableOutline = true;
            label.outlineColor = new Color(30, 20, 10, 255);
            label.outlineWidth = 2;
            this._placeName(label);
            this._nameLabel = label;
        }
        return this._nameLabel;
    }

    /** 名字的字級與位置跟著節點大小 */
    private _placeName(label: Label): void {
        const box = this.node.getComponent(UITransform);
        const width = box?.width ?? 100;
        const height = box?.height ?? 100;
        const size = Math.max(NAME_FONT_MIN, Math.min(NAME_FONT_MAX, Math.round(width * NAME_FONT_RATIO)));
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.node.getComponent(UITransform)!.setContentSize(width, size + 8);
        label.node.setPosition((0.5 - (box?.anchorX ?? 0.5)) * width, (0.12 - (box?.anchorY ?? 0.5)) * height);
    }

    /** 有 hint＝全身圖裁半身（開遮罩＋位移）；否則等比放進框內置中（關遮罩、位移復位）。 */
    private _fit(sprite: Sprite, hint: BustHint | null): void {
        const box = this.node.getComponent(UITransform);
        const size = sprite.spriteFrame?.originalSize;
        if (!box || !size || !size.width || !size.height || !box.width || !box.height) return;
        const clip = this._clip!.node;
        clip.getComponent(UITransform)!.setContentSize(box.width, box.height);
        clip.setPosition((0.5 - box.anchorX) * box.width, (0.5 - box.anchorY) * box.height);
        this._clip!.enabled = !!hint;
        const scale = Math.min(box.width / size.width, box.height / size.height);
        const place = hint
            ? placeBustFromFull(size.width, size.height, box.width, box.height, hint)
            : { width: size.width * scale, height: size.height * scale, x: 0, y: 0 };
        sprite.node.getComponent(UITransform)!.setContentSize(place.width, place.height);
        sprite.node.setPosition(place.x, place.y);
    }
}
