/** 日常動作持物圖示：每人一個節點，圖換了才重建；path 為 null 就清掉。 */
import { Color, Graphics, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../../core/systems/ResourceScope';
import type { CityEmote } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { newUiNode } from './LifeUiKit';
import { loadStreetSpriteFrame } from '../UiAtlasImage';

export class LifeDailyActIcons {
    private items: Record<string, { node: Node; path: string }> = Object.create(null);

    /** 持物圖示借的圖；clear() 時歸還 */
    private res: ResourceScope | null = null;

    public sync(id: string, parent: Node, path: string | null, x: number, y: number, size: number): void {
        let item = this.items[id];
        if (item && (item.path !== path || !item.node.isValid)) { this.remove(id); item = undefined as never; }
        if (!path) return;
        if (!item) {
            const node = newUiNode('LifeHoldIcon', parent);
            const sprite = node.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            item = this.items[id] = { node, path };
            const res = this.res ??= services().resource.scope('LifeHoldIcon');
            loadStreetSpriteFrame(`${path}/spriteFrame`, (err, frame) => {
                if (err || !frame) return;
                res.hold(frame);
                if (!node.isValid) return;
                sprite.spriteFrame = frame;
            });
        }
        item.node.getComponent(UITransform)!.setContentSize(size, size);
        item.node.setPosition(x, y, 0);
    }

    private thoughts: Record<string, { node: Node; key: string }> = Object.create(null);

    /** 頭旁的念頭泡泡（白圓＋兩個小點＋表情）；emote 為 null 就清掉 */
    public syncThought(id: string, parent: Node, emote: CityEmote | null, x: number, y: number, r: number): void {
        let item = this.thoughts[id];
        const key = `${emote}:${Math.round(r)}`;
        if (item && (!emote || item.key !== key || !item.node.isValid)) { this.removeThought(id); item = undefined as never; }
        if (!emote) return;
        if (!item) {
            const node = newUiNode('LifeThought', parent);
            const g = node.addComponent(Graphics);
            g.fillColor = new Color(255, 255, 255, 230);
            g.circle(0, 0, r * 1.35);
            g.circle(r * 1.05, -r * 1.3, r * 0.32);
            g.circle(r * 1.45, -r * 1.85, r * 0.18);
            g.fill();
            paintCityEmote(newUiNode('Emote', node).addComponent(Graphics), emote, r);
            item = this.thoughts[id] = { node, key };
        }
        item.node.setPosition(x, y, 0);
    }

    private removeThought(id: string): void {
        const item = this.thoughts[id];
        if (!item) return;
        delete this.thoughts[id];
        if (item.node.isValid) item.node.destroy();
    }

    public remove(id: string): void {
        const item = this.items[id];
        if (!item) return;
        delete this.items[id];
        if (item.node.isValid) item.node.destroy();
    }

    public clear(): void {
        for (const id of Object.keys(this.items)) this.remove(id);
        for (const id of Object.keys(this.thoughts)) this.removeThought(id);
        this.res?.dispose();
        this.res = null;
    }
}
