/**
 * StreetResidentCrowd — 大街上的街坊：沿用路人層畫大頭與走動，另掛名字牌
 *
 *  - 名字只有繁中資料，其他語系不掛（不露出中文）；
 *  - 點一下用同職業的路人台詞庫冒一句；不自己冒話；
 *  - 名單換了整組重建（一個時段最多一次）。
 */
import { Color, Label, Layers, Node, UITransform } from 'cc';
import type { PasserbyLineService } from '../../../core/dialogue/PasserbyLineService';
import type { TownResident } from '../../../core/life/LifeTownResidents';
import { CivilianStreetLayer } from '../../civilian/CivilianStreetLayer';
import { PasserbyTalkLayer, type PasserbyTalkHost } from '../../civilian/PasserbyTalkLayer';
import { PASSERBY_ZH_LOCALE } from '../../civilian/PasserbyZhOnly';
import type { PasserbyTalkConfig, TalkRect } from '../../civilian/PasserbyTalkModel';
import { residentHeadPath, residentOccupation } from '../StreetResidents';
import { STREET_DOG_BARK_KEY, streetDogBark } from '../StreetDogModel';
import { StreetDogView } from './StreetDogView';

export interface ResidentTalkSetup {
    lines: PasserbyLineService;
    cfg: PasserbyTalkConfig;
    host: PasserbyTalkHost;
    onStreet: boolean;
}

export class StreetResidentCrowd {
    public readonly layer: CivilianStreetLayer;
    public readonly count: number;
    private talk: PasserbyTalkLayer | null = null;
    private bubbles: Node | null = null;
    private dog: StreetDogView | null = null;

    constructor(
        public readonly key: string,
        list: readonly TownResident[],
        parent: Node,
        below: Node,
        diameter: number,
        locale: string,
        ring: Color,
        talk: ResidentTalkSetup | null = null,
        translate: (key: string) => string = () => STREET_DOG_BARK_KEY,
    ) {
        this.count = list.length;
        this.layer = CivilianStreetLayer.create(parent, diameter, 0, below, () => '',
            (i) => (list[i] ? residentHeadPath(list[i].id) : null), ring);
        this.layer.setMaxVisible(this.count);
        this.layer.addWalkers(this.count);
        this.layer.setCrowd(this.count);
        if (talk) {
            // 泡泡排在武將層之上
            const bubbles = new Node('ResidentTalk');
            bubbles.layer = Layers.Enum.UI_2D;
            bubbles.addComponent(UITransform);
            parent.addChild(bubbles);
            bubbles.setSiblingIndex(below.getSiblingIndex() + 1);
            this.bubbles = bubbles;
            this.talk = new PasserbyTalkLayer(bubbles, this.layer, talk.lines, talk.cfg, talk.host, (i) => residentOccupation(list[i].id));
            this.talk.setOnStreet(talk.onStreet);
        }
        // 大黃犬：先放在第一位路人旁，長街版面隨後由 placeAt 移到路面點
        const first = this.layer.rectOf(0);
        this.dog = new StreetDogView(parent, diameter, streetDogBark(translate), first.x + diameter * 1.3, first.y);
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
        const label = node.addComponent(Label);
        label.fontSize = Math.max(18, Math.round(d * 0.3));
        label.lineHeight = label.fontSize + 4;
        // 整行掛在圓框下緣外，不壓下巴
        node.setPosition(0, -d * 0.5 - label.lineHeight / 2, 0);
        label.color = new Color(255, 248, 230, 255);
        label.enableOutline = true;
        label.outlineColor = new Color(40, 26, 14, 255);
        label.outlineWidth = 3;
        label.string = name;
    }

    /** 街坊站指定落點，狗站 dog 那一格 */
    public placeAt(spots: readonly { x: number; y: number }[], d: number, roam: number, dog: { x: number; y: number } | null): void {
        this.layer.placeAt(spots, d, roam);
        // 沒有路面可站就不顯示，不讓牠停在舊位置（浮在屋頂上）
        if (this.dog) this.dog.root.active = !!dog;
        if (dog) this.dog?.moveTo(dog.x, dog.y);
    }

    public dogRect(): TalkRect | null {
        return this.dog?.rect() ?? null;
    }

    public rects(): TalkRect[] {
        return this.layer.shownIndexes().map((i) => this.layer.rectOf(i));
    }

    public tick(dt: number): void {
        this.layer.tick(dt);
        this.talk?.tick(dt);
        this.dog?.tick(dt);
    }

    /** 點到街坊就冒一句；沒點到回 false */
    public tap(x: number, y: number): boolean {
        if (this.dog?.tap(x, y)) return true;
        return this.talk?.tap(x, y) ?? false;
    }

    public setOnStreet(on: boolean): void {
        if (this.talk) this.talk.setOnStreet(on);
        else this.layer.setVisible(on);
    }

    public setMuted(on: boolean, near?: (node: Node) => boolean): void {
        this.talk?.setMuted(on, near);
    }

    public hideAll(): void {
        this.talk?.hideAll();
    }

    public destroy(): void {
        this.talk?.dispose();
        this.dog?.destroy();
        this.bubbles?.destroy();
        this.layer.destroy();
    }
}
