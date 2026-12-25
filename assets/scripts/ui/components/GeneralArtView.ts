// @spec-source → 使用者裁定 2026-12-25（全遊戲只有一套武將圖讀取器）；規格-武將圖統一讀取器-1225
/**
 * GeneralArtView — 掛在節點上的共用武將圖元件。show(id, kind) 就會載圖、置中、缺圖顯示剪影＋名字。
 *
 * 圖依節點的 UITransform 大小等比置中放入；節點銷毀時歸還圖。
 * Unity 對照：一個可重用的 Image Prefab，SetData(id, kind) 換圖，OnDestroy 卸載。
 */
import { _decorator, Color, Component, Label, Node, Sprite, UITransform } from 'cc';
import { battleGeneralDisplayName } from '../../battle/shared/BattleLogLabel';
import { battleTr } from '../../core/managers/BattleTr';
import { GeneralArt, GeneralArtSlot, type GeneralArtKind, type GeneralArtOptions } from '../core/GeneralArt';

const { ccclass } = _decorator;

/** 暫代像名字的字級：節點寬的比例，限制在可讀範圍 */
const NAME_FONT_RATIO = 0.16;
const NAME_FONT_MIN = 14;
const NAME_FONT_MAX = 36;

@ccclass('GeneralArtView')
export class GeneralArtView extends Component {
    private _slot = new GeneralArtSlot();
    private _art: Sprite | null = null;
    private _name: Label | null = null;
    private _shownKey = '';

    async show(id: string, kind: GeneralArtKind, opts?: GeneralArtOptions): Promise<void> {
        const key = `${id}|${kind}`;
        // 換人的瞬間先藏舊圖，避免載入中顯示成上一位
        if (key !== this._shownKey) this._hide();
        this._shownKey = key;
        const result = await this._slot.request(id, kind, opts);
        if (!result || !this.node?.isValid) return;
        const art = this._ensureArt();
        art.spriteFrame = result.frame;
        art.node.active = !!result.frame;
        this._fit(art);
        if (!result.isPlaceholder) {
            if (this._name) this._name.node.active = false;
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
        if (this._name) this._name.node.active = false;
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
            this._art = this._child('GeneralArt').addComponent(Sprite);
            this._art.sizeMode = Sprite.SizeMode.CUSTOM;
            // 名字要蓋在圖上面
            this._art.node.setSiblingIndex(0);
        }
        return this._art;
    }

    private _ensureName(): Label {
        if (!this._name) {
            const label = this._child('GeneralArtName').addComponent(Label);
            const box = this.node.getComponent(UITransform);
            const width = box?.width ?? 100;
            const height = box?.height ?? 100;
            const size = Math.max(NAME_FONT_MIN, Math.min(NAME_FONT_MAX, Math.round(width * NAME_FONT_RATIO)));
            label.fontSize = size;
            label.lineHeight = size + 4;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = false;
            label.enableOutline = true;
            label.outlineColor = new Color(30, 20, 10, 255);
            label.outlineWidth = 2;
            label.node.getComponent(UITransform)!.setContentSize(width, size + 8);
            label.node.setPosition((0.5 - (box?.anchorX ?? 0.5)) * width, (0.12 - (box?.anchorY ?? 0.5)) * height);
            this._name = label;
        }
        return this._name;
    }

    /** 等比放進節點框內並置中。 */
    private _fit(sprite: Sprite): void {
        const box = this.node.getComponent(UITransform);
        const size = sprite.spriteFrame?.originalSize;
        if (!box || !size || !size.width || !size.height) return;
        const scale = Math.min(box.width / size.width, box.height / size.height);
        sprite.node.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
        sprite.node.setPosition((0.5 - box.anchorX) * box.width, (0.5 - box.anchorY) * box.height);
    }
}
