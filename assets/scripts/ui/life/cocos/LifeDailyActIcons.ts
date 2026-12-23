/** 日常動作持物圖示：每人一個節點，圖換了才重建；path 為 null 就清掉。 */
import { Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import { newUiNode } from './LifeUiKit';

export class LifeDailyActIcons {
    private items: Record<string, { node: Node; path: string }> = Object.create(null);

    public sync(id: string, parent: Node, path: string | null, x: number, y: number, size: number): void {
        let item = this.items[id];
        if (item && (item.path !== path || !item.node.isValid)) { this.remove(id); item = undefined as never; }
        if (!path) return;
        if (!item) {
            const node = newUiNode('LifeHoldIcon', parent);
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            item = this.items[id] = { node, path };
            resources.load(`${path}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (err || !frame || !node.isValid) return;
                sprite.spriteFrame = frame;
            });
        }
        item.node.getComponent(UITransform)!.setContentSize(size, size);
        item.node.setPosition(x, y, 0);
    }

    public remove(id: string): void {
        const item = this.items[id];
        if (!item) return;
        delete this.items[id];
        if (item.node.isValid) item.node.destroy();
    }

    public clear(): void {
        for (const id of Object.keys(this.items)) this.remove(id);
    }
}
