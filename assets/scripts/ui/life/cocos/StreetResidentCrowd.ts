/**
 * StreetResidentCrowd — 大街上的街坊：沿用路人層畫大頭與走動，另掛名字牌
 *
 *  - 名字只有繁中資料，其他語系不掛（不露出中文）；
 *  - 名單換了整組重建（一個時段最多一次）。
 */
import { Color, Label, Layers, Node, UITransform } from 'cc';
import type { TownResident } from '../../../core/life/LifeTownResidents';
import { CivilianStreetLayer } from '../../civilian/CivilianStreetLayer';
import { passerbyQHeadPath } from '../../civilian/PasserbyQHead';
import { PASSERBY_ZH_LOCALE } from '../../civilian/PasserbyZhOnly';
import type { TalkRect } from '../../civilian/PasserbyTalkModel';
import { residentOccupation } from '../StreetResidents';

export class StreetResidentCrowd {
    public readonly layer: CivilianStreetLayer;
    public readonly count: number;

    constructor(
        public readonly key: string,
        list: readonly TownResident[],
        parent: Node,
        below: Node,
        diameter: number,
        locale: string,
        ring: Color,
    ) {
        this.count = list.length;
        this.layer = CivilianStreetLayer.create(parent, diameter, 0, below, () => '',
            (i) => (list[i] ? passerbyQHeadPath(residentOccupation(list[i].id)) : null), ring);
        this.layer.setMaxVisible(this.count);
        this.layer.addWalkers(this.count);
        this.layer.setCrowd(this.count);
        if (locale !== PASSERBY_ZH_LOCALE) return;
        list.forEach((r, i) => this.addName(i, r.name, diameter));
    }

    private addName(index: number, name: string, d: number): void {
        const root = this.layer.nodeOf(index);
        if (!root) return;
        const node = new Node('ResidentName');
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform);
        root.addChild(node);
        node.setPosition(0, -d * 0.5, 0);
        const label = node.addComponent(Label);
        label.fontSize = Math.max(18, Math.round(d * 0.3));
        label.lineHeight = label.fontSize + 4;
        label.color = new Color(255, 248, 230, 255);
        label.enableOutline = true;
        label.outlineColor = new Color(40, 26, 14, 255);
        label.outlineWidth = 3;
        label.string = name;
    }

    public rects(): TalkRect[] {
        return this.layer.shownIndexes().map((i) => this.layer.rectOf(i));
    }

    public tick(dt: number): void {
        this.layer.tick(dt);
    }

    public destroy(): void {
        this.layer.destroy();
    }
}
