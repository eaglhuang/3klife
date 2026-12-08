import { _decorator, Color, Component, Label, Node, Sprite, Vec3, tween } from 'cc';
import type { FloatLine, InteractionView } from '../core/LordInteractionController';

const { ccclass, property } = _decorator;

/**
 * 諸侯來訪互動面板（天下大勢季度演出後彈出）。
 * - 只負責顯示 InteractionView 與轉發選項點擊；效果與排隊在 LordInteractionController。
 * - 頭像：有 portraitSprite 就顯示；沒有時用勢力色塊加姓氏字（portraitFallback）。
 * - 選項按鈕最多 3 個，多餘的按鈕節點隱藏。
 * - 彈窗走 LobbyPopupLayer 的 popup 層（LobbyPopupLayer.ts 的 LOBBY_POPUP_HOST_ORDER）。
 */
@ccclass('LordInteractionPanel')
export class LordInteractionPanel extends Component {
    @property(Label)
    public titleLabel: Label | null = null;

    @property(Label)
    public lordNameLabel: Label | null = null;

    @property(Label)
    public openingLabel: Label | null = null;

    @property(Label)
    public bodyLabel: Label | null = null;

    @property(Sprite)
    public portraitSprite: Sprite | null = null;

    @property(Node)
    public portraitFallback: Node | null = null;

    @property(Label)
    public surnameLabel: Label | null = null;

    @property([Node])
    public optionNodes: Node[] = [];

    /** 飄字的節點，每條一個 Label，依序往上飄淡出。 */
    @property(Node)
    public floatTextTemplate: Node | null = null;

    private _onChoose: ((choiceId: string) => void) | null = null;
    private _optionIds: string[] = [];

    public bindChoose(handler: (choiceId: string) => void): void {
        this._onChoose = handler;
        this.optionNodes.forEach((node, index) => {
            node.on(Node.EventType.TOUCH_END, () => {
                const id = this._optionIds[index];
                if (id !== undefined && this._onChoose) this._onChoose(id);
            }, this);
        });
    }

    public render(view: InteractionView): void {
        if (this.titleLabel) this.titleLabel.string = view.title;
        if (this.lordNameLabel) this.lordNameLabel.string = view.lordName;
        if (this.openingLabel) this.openingLabel.string = view.opening;
        if (this.bodyLabel) this.bodyLabel.string = view.body;
        this.renderPortrait(view);
        this._optionIds = view.options.map((o) => o.id);
        this.optionNodes.forEach((node, index) => {
            const option = view.options[index];
            node.active = option !== undefined;
            if (option) {
                const label = node.getComponentInChildren(Label);
                if (label) label.string = option.label;
            }
        });
    }

    /** 選完後顯示諸侯的反應台詞（沿用開場台詞欄）；沒有台詞就不動。 */
    public showReaction(text: string | null): void {
        if (this.openingLabel && text) this.openingLabel.string = text;
    }

    /** 選完後把飄字依序往上飄出；lines 為空就不動作。 */
    public showFloatLines(lines: readonly FloatLine[]): void {
        const template = this.floatTextTemplate;
        if (!template || lines.length === 0) return;
        lines.forEach((line, index) => {
            const node = this.node.getChildByName(`float_${index}`) ?? new Node(`float_${index}`);
            if (!node.parent) {
                this.node.addChild(node);
                node.setPosition(template.position);
                node.addComponent(Label);
            }
            const label = node.getComponent(Label);
            if (label) {
                label.string = line.text;
                label.color = line.positive ? Color.GREEN : Color.RED;
            }
            node.active = true;
            node.setPosition(template.position.x, template.position.y - index * 32, 0);
            tween(node)
                .by(0.9, { position: new Vec3(0, 60, 0) })
                .call(() => { node.active = false; })
                .start();
        });
    }

    private renderPortrait(view: InteractionView): void {
        const isAvatar = view.portrait.kind === 'avatar';
        if (this.portraitSprite) this.portraitSprite.node.active = isAvatar;
        if (this.portraitFallback) {
            this.portraitFallback.active = !isAvatar;
            if (!isAvatar) {
                const sprite = this.portraitFallback.getComponent(Sprite);
                if (sprite) sprite.color = new Color(view.portrait.color);
            }
        }
        if (this.surnameLabel) {
            this.surnameLabel.node.active = !isAvatar;
            if (view.portrait.kind === 'color') this.surnameLabel.string = view.portrait.surname;
        }
    }
}
