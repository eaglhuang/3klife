/**
 * CardTextLayer.test.ts — 虎符卡文字搬到共用文字層（避免打斷合批）
 * 測試時 'cc' 是 register-cc-test-stub 的假模組，Node 沒有變換與兄弟順序，
 * 所以這裡用一個最小的 FakeNode（只實作 CardTextLayer 會用到的介面）。
 */
import { TestSuite, assert } from './TestRunner';
import { Label, Sprite, UIOpacity, Vec3, Widget } from 'cc';
import type { Node } from 'cc';
import { CardTextLayer } from '../assets/scripts/ui/components/CardTextLayer';

class FakeNode {
    children: FakeNode[] = [];
    active = true;
    activeInHierarchy = true;
    isValid = true;
    worldPosition = new Vec3(0, 0, 0);
    worldScale = new Vec3(1, 1, 1);
    private _parent: FakeNode | null = null;
    private readonly _components = new Map<unknown, any>();

    constructor(public name: string) {}

    get parent(): FakeNode | null { return this._parent; }
    set parent(v: FakeNode | null) {
        if (this._parent) this._parent.children = this._parent.children.filter((c) => c !== this);
        this._parent = v;
        if (v) v.children.push(this);
    }

    setParent(v: FakeNode): void { this.parent = v; }
    getSiblingIndex(): number { return this._parent ? this._parent.children.indexOf(this) : 0; }
    setSiblingIndex(i: number): void {
        const p = this._parent;
        if (!p) return;
        p.children = p.children.filter((c) => c !== this);
        p.children.splice(i, 0, this);
    }
    setWorldPosition(p: Vec3): void { this.worldPosition = new Vec3(p.x, p.y, p.z); }
    addComponent(ctor: new () => unknown): any {
        const c: any = new ctor();
        if (ctor === UIOpacity) c.opacity = 255;
        this._components.set(ctor, c);
        return c;
    }
    getComponent(ctor: unknown): any {
        return this._components.get(ctor) ?? null;
    }
    destroy(): void { this.parent = null; this.isValid = false; }
}

const asNode = (n: FakeNode): Node => n as unknown as Node;

function makeLabel(name: string, x: number, y: number, withWidget = false): FakeNode {
    const n = new FakeNode(name);
    n.worldPosition = new Vec3(x, y, 0);
    n.addComponent(Label);
    if (withWidget) {
        const w = n.addComponent(Widget);
        w.enabled = true;
        w.isValid = true;
        w.updateAlignment = (): void => { w.aligned = (w.aligned ?? 0) + 1; };
    }
    return n;
}

/** 一張卡：背景、文字 l1（有 Widget）、圖示、文字 l2；圖示底下再一個深層文字 l3 */
function makeCard(host: FakeNode, name: string, x: number, y: number): { card: FakeNode; labels: FakeNode[] } {
    const card = new FakeNode(name);
    card.worldPosition = new Vec3(x, y, 0);
    card.parent = host;
    new FakeNode(`${name}-bg`).parent = card;
    const l1 = makeLabel(`${name}-l1`, x + 10, y + 5, true);
    l1.parent = card;
    const icon = new FakeNode(`${name}-icon`);
    icon.parent = card;
    const l2 = makeLabel(`${name}-l2`, x + 20, y + 8);
    l2.parent = card;
    const deep = makeLabel(`${name}-l3`, x + 30, y + 9);
    deep.parent = icon;
    return { card, labels: [l1, l2, deep] };
}

export function createCardTextLayerSuite(): TestSuite {
    const suite = new TestSuite('CardTextLayer (虎符卡文字共用層 避免打斷合批)');

    suite.test('attach 後所有 Label 都在文字層，且文字層排在所有卡之後', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const b = makeCard(host, 'B', 0, -100);
        const layer = new FakeNode('layer');
        layer.parent = host;
        // 一張卡一個實例
        const textA = new CardTextLayer();
        const textB = new CardTextLayer();
        textA.attach(asNode(a.card), asNode(layer));
        textB.attach(asNode(b.card), asNode(layer));
        assert.isTrue(host.children.indexOf(layer) > host.children.indexOf(a.card), '文字層要在卡 A 之後');
        assert.isTrue(host.children.indexOf(layer) > host.children.indexOf(b.card), '文字層要在卡 B 之後');
        for (const l of [...a.labels, ...b.labels]) {
            assert.isTrue(l.parent === layer, `${l.name} 應在文字層`);
        }
        assert.isTrue(a.card.children.some((c) => c.name === 'A-bg'), '底圖不動');
        assert.isTrue(a.card.children.some((c) => c.name === 'A-icon'), '圖示不動');
        assert.isTrue(textA.attached && textB.attached);
    });

    suite.test('detach 搬回原父節點與原順序，並恢復 Widget 的 enabled', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const before = a.card.children.map((c) => c.name).join(',');
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        const widget = a.labels[0].getComponent(Widget);
        assert.isFalse(widget.enabled, 'attach 後 Widget 要停用');
        assert.equals(1, widget.aligned, 'attach 時要先 updateAlignment');
        text.detach();
        assert.isTrue(widget.enabled, 'detach 後 Widget 要恢復');
        assert.equals(before, a.card.children.map((c) => c.name).join(','), '卡的子節點順序要還原');
        assert.isTrue(a.labels[2].parent === a.card.children.find((c) => c.name === 'A-icon'), '深層文字要回到原父節點');
        assert.isFalse(text.attached);
    });

    suite.test('sync 依卡的 worldPosition／worldScale 換算文字的世界座標與縮放', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        a.card.worldPosition = new Vec3(100, 200, 0);
        a.card.worldScale = new Vec3(2, 2, 1);
        text.sync();
        // 文字原本相對卡的偏移 (10,5)，卡放大兩倍後為 (20,10)
        assert.equals(120, a.labels[0].worldPosition.x, 'x 要跟著卡走');
        assert.equals(210, a.labels[0].worldPosition.y, 'y 要跟著卡走');
        assert.equals(2, a.labels[0].worldScale.x, '縮放要跟著卡走');
        text.detach();
    });

    suite.test('卡隱藏時文字一起隱藏，detach 後還原自己的 active 旗標', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        a.card.activeInHierarchy = false;
        text.sync();
        assert.isFalse(a.labels[0].active, '卡隱藏時文字應隱藏');
        text.detach();
        assert.isTrue(a.labels[0].active, 'detach 後文字 active 還原');
    });

    suite.test('卡的透明度會乘進文字的 UIOpacity', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        a.card.addComponent(UIOpacity).opacity = 128;
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        text.sync();
        assert.equals(128, a.labels[0].getComponent(UIOpacity).opacity, '卡 50% 透明，文字也要 50%');
        text.detach();
        assert.equals(255, a.labels[0].getComponent(UIOpacity).opacity, 'detach 後透明度回到 255');
    });

    suite.test('card 銷毀後文字不殘留（sync 與 detach 都要處理）', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        a.card.isValid = false;
        text.sync();
        for (const l of a.labels) assert.isTrue(l.parent === null, `${l.name} 應已銷毀`);
        assert.isFalse(text.attached, '卡銷毀後不再持有卡');

        const b = makeCard(host, 'B', 0, -100);
        const text2 = new CardTextLayer();
        text2.attach(asNode(b.card), asNode(layer));
        b.card.isValid = false;
        text2.detach();
        for (const l of b.labels) assert.isTrue(l.parent === null, `detach 時 ${l.name} 也要銷毀`);
    });

    suite.test('遮罩蓋住的文字依遮罩透明度調暗（只動 UIOpacity）；遮罩之後的字維持原亮度', () => {
        const host = new FakeNode('host');
        const card = new FakeNode('C');
        card.parent = host;
        new FakeNode('C-bg').parent = card;
        const under = makeLabel('C-under', 10, 5);
        under.parent = card;
        const mask = new FakeNode('C-mask');
        mask.parent = card;
        (mask.addComponent(Sprite) as any).color = { a: 128 };
        const over = makeLabel('C-over', 20, 8);
        over.parent = card;
        const layer = new FakeNode('layer');
        layer.parent = host;
        const text = new CardTextLayer();
        text.attach(asNode(card), asNode(layer), asNode(mask));
        text.sync();
        assert.equals(127, under.getComponent(UIOpacity).opacity, '遮罩 50% 不透明，遮罩下的字要變暗');
        assert.equals(255, over.getComponent(UIOpacity).opacity, '遮罩之後的字維持原亮度');
        mask.activeInHierarchy = false;
        text.sync();
        assert.equals(255, under.getComponent(UIOpacity).opacity, '遮罩隱藏時不暗化');
        mask.activeInHierarchy = true;
        text.sync();
        text.detach();
        assert.equals(255, under.getComponent(UIOpacity).opacity, 'detach 後還原原值');
    });

    return suite;
}
