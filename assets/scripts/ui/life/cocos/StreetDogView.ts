/**
 * StreetDogView — 大街上的大黃犬節點（點了晃一晃＋泡泡叫一聲；動畫與狀態見 StreetDogModel）
 *
 *  - 腳底對齊路面（錨點在下中）；大小由呼叫端給武將頭直徑，這裡只縮不放大；
 *  - 素材讀不到就不顯示；沒有叫聲譯文就只晃、不冒泡。
 */
import { Color, Label, Layers, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { Lease } from '../../../core/systems/ResourceScope';
import { STREET_DOG_TEXTURE, StreetDogState, streetDogHeight, streetDogWidth } from '../StreetDogModel';

function toUi(node: Node): void {
    node.layer = Layers.Enum.UI_2D;
}

export class StreetDogView {
    public readonly root: Node;
    private readonly body: Node;
    private readonly sprite: Sprite;
    private readonly bubble: Node;
    private readonly state = new StreetDogState();
    private readonly res = services().resource.scope('StreetDog');
    private width = 0;
    private height = 0;

    constructor(parent: Node, headDiameter: number, private readonly bark: string | null, x: number, y: number) {
        this.root = new Node('StreetDog');
        toUi(this.root);
        this.root.addComponent(UITransform);
        parent.addChild(this.root);
        this.root.setPosition(x, y, 0);

        this.height = streetDogHeight(headDiameter);
        this.width = streetDogWidth(this.height);
        this.body = new Node('Body');
        toUi(this.body);
        this.body.addComponent(UITransform).setContentSize(this.width, this.height);
        this.body.setPosition(0, this.height / 2, 0);
        this.root.addChild(this.body);
        this.sprite = this.body.addComponent(Sprite);
        this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        this.body.active = false;

        this.bubble = new Node('Bark');
        toUi(this.bubble);
        this.bubble.addComponent(UITransform);
        this.bubble.setPosition(0, this.height + 8, 0);
        this.root.addChild(this.bubble);
        const label = this.bubble.addComponent(Label);
        label.fontSize = Math.max(16, Math.round(headDiameter * 0.22));
        label.color = new Color(255, 248, 230, 255);
        label.enableOutline = true;
        label.outlineColor = new Color(40, 26, 14, 255);
        label.outlineWidth = 3;
        label.string = bark ?? '';
        this.bubble.active = false;

        this.root.once(Node.EventType.NODE_DESTROYED, () => { this.res.dispose(); });
        this.res.load<Texture2D>(STREET_DOG_TEXTURE, 'texture').then((lease: Lease<Texture2D> | null) => {
            if (!lease) return;
            if (!this.root.isValid) { lease.release(); return; }
            const frame = new SpriteFrame();
            frame.texture = lease.asset;
            this.sprite.spriteFrame = frame;
            this.body.active = true;
        }, () => { /* 素材讀不到就不顯示 */ });
    }

    /** 換落點（腳底） */
    public moveTo(x: number, y: number): void {
        this.root.setPosition(x, y, 0);
    }

    /** 目前佔的方框（與父節點同座標）；圖還沒載到回 null */
    public rect(): { x: number; y: number; w: number; h: number } | null {
        const p = this.root.position;
        return this.root.active && this.body.active ? { x: p.x - this.width / 2, y: p.y, w: this.width, h: this.height } : null;
    }

    /** 點到狗：回 true；只看有沒有點到，動畫由 tick 推進 */
    public tap(x: number, y: number): boolean {
        const p = this.root.position;
        const hit = x >= p.x - this.width / 2 && x <= p.x + this.width / 2 && y >= p.y && y <= p.y + this.height;
        if (!hit || !this.root.active || !this.body.active) return false;
        this.state.tap();
        return true;
    }

    public tick(dt: number): void {
        this.state.tick(dt);
        this.body.angle = this.state.angle();
        this.bubble.active = this.state.bubbleOn() && this.bark !== null;
    }

    public destroy(): void {
        this.root.destroy();
    }
}
