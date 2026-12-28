/**
 * CardTextLayer.test.ts — 虎符卡文字搬到共用文字層（避免打斷合批）
 * 測試時 'cc' 是 register-cc-test-stub 的假模組，Node 沒有變換與兄弟順序，
 * 所以這裡用一個最小的 FakeNode（只實作 CardTextLayer 會用到的介面）。
 */
import { TestSuite, assert } from './TestRunner';
import { Label, Sprite, UIOpacity, Vec3, Widget } from 'cc';
import type { Node } from 'cc';
import { CardTextLayer } from '../assets/scripts/ui/components/CardTextLayer';

const nz = (v: number): number => (v === 0 ? 1 : v);

/**
 * 仿引擎行為：本地變換（position／scale，Cocos 的本地值）相對父節點；
 * setParent 預設不改本地值（同 Cocos keepWorldTransform=false），所以搬家後世界座標會跟著本地值變。
 * 旋轉與錨點這裡不建模（CardTextLayer 不寫它們）。
 */
class FakeNode {
    children: FakeNode[] = [];
    active = true;
    activeInHierarchy = true;
    isValid = true;
    position = new Vec3(0, 0, 0);
    scale = new Vec3(1, 1, 1);
    private _parent: FakeNode | null = null;
    private readonly _components = new Map<unknown, any>();

    constructor(public name: string) {}

    get parent(): FakeNode | null { return this._parent; }
    set parent(v: FakeNode | null) {
        if (this._parent) this._parent.children = this._parent.children.filter((c) => c !== this);
        this._parent = v;
        if (v) v.children.push(this);
    }

    get worldPosition(): Vec3 {
        const p = this._parent;
        const lp = this.position;
        if (!p) return new Vec3(lp.x, lp.y, lp.z);
        const pw = p.worldPosition;
        const ps = p.worldScale;
        return new Vec3(pw.x + ps.x * lp.x, pw.y + ps.y * lp.y, pw.z + ps.z * lp.z);
    }
    set worldPosition(v: Vec3) {
        const p = this._parent;
        if (!p) { this.position = new Vec3(v.x, v.y, v.z); return; }
        const pw = p.worldPosition;
        const ps = p.worldScale;
        this.position = new Vec3((v.x - pw.x) / nz(ps.x), (v.y - pw.y) / nz(ps.y), (v.z - pw.z) / nz(ps.z));
    }

    get worldScale(): Vec3 {
        const p = this._parent;
        const ls = this.scale;
        if (!p) return new Vec3(ls.x, ls.y, ls.z);
        const ps = p.worldScale;
        return new Vec3(ps.x * ls.x, ps.y * ls.y, ps.z * ls.z);
    }
    set worldScale(v: Vec3) {
        const p = this._parent;
        if (!p) { this.scale = new Vec3(v.x, v.y, v.z); return; }
        const ps = p.worldScale;
        this.scale = new Vec3(v.x / nz(ps.x), v.y / nz(ps.y), v.z / nz(ps.z));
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

/** 本地變換快照（位置＋縮放），用來比對搬移前後是否完全一致 */
const localSnap = (n: FakeNode): string =>
    JSON.stringify([n.position.x, n.position.y, n.position.z, n.scale.x, n.scale.y, n.scale.z]);
const worldSnap = (n: FakeNode): string =>
    JSON.stringify([n.worldPosition.x, n.worldPosition.y, n.worldPosition.z, n.worldScale.x, n.worldScale.y, n.worldScale.z]);

const asNode = (n: FakeNode): Node => n as unknown as Node;

/** lx／ly 為相對父節點（卡）的本地偏移 */
function makeLabel(name: string, lx: number, ly: number, withWidget = false): FakeNode {
    const n = new FakeNode(name);
    n.position = new Vec3(lx, ly, 0);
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
    const l1 = makeLabel(`${name}-l1`, 10, 5, true);
    l1.parent = card;
    const icon = new FakeNode(`${name}-icon`);
    icon.parent = card;
    const l2 = makeLabel(`${name}-l2`, 20, 8);
    l2.parent = card;
    const deep = makeLabel(`${name}-l3`, 30, 9);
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

    suite.test('同一張卡搬出搬回 20 次，本地座標與縮放完全不變（世界座標也不變）', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 100, 200);
        a.card.worldScale = new Vec3(2, 2, 1);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const localBefore = a.labels.map(localSnap);
        const worldBefore = a.labels.map(worldSnap);
        const text = new CardTextLayer();
        for (let i = 0; i < 20; i++) {
            text.attach(asNode(a.card), asNode(layer));
            text.sync();
            text.detach();
            assert.equals(localBefore.join('|'), a.labels.map(localSnap).join('|'), `第 ${i + 1} 次搬回後本地座標／縮放要與原本相同`);
            assert.equals(worldBefore.join('|'), a.labels.map(worldSnap).join('|'), `第 ${i + 1} 次搬回後世界座標要與原本相同`);
        }
        assert.isTrue(a.labels.every((l) => l.parent && l.parent.name !== 'layer'), '搬回後文字不應留在文字層');
    });

    suite.test('卡中途移動、縮放後 detach：文字本地值回到原值，並仍貼在卡上', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 0, 0);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const localBefore = localSnap(a.labels[0]);
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        a.card.worldPosition = new Vec3(300, -50, 0);
        a.card.worldScale = new Vec3(3, 3, 1);
        text.sync();
        text.detach();
        assert.equals(localBefore, localSnap(a.labels[0]), '卡移動後 detach，文字本地座標要回到原值');
        assert.equals(330, a.labels[0].worldPosition.x, '文字世界座標要跟著卡（x）');
        assert.equals(-35, a.labels[0].worldPosition.y, '文字世界座標要跟著卡（y）');
        assert.equals(3, a.labels[0].worldScale.x, '文字世界縮放要跟著卡');
    });

    suite.test('卡中途重排或銷毀後 detach 不出錯，文字本地值仍還原', () => {
        const host = new FakeNode('host');
        const a = makeCard(host, 'A', 100, 200);
        const layer = new FakeNode('layer');
        layer.parent = host;
        const localBefore = localSnap(a.labels[0]);
        const text = new CardTextLayer();
        text.attach(asNode(a.card), asNode(layer));
        // 搬出期間重排：把底圖移到最後，並讓卡在 host 裡移到最前
        const bg = a.card.children.find((c) => c.name === 'A-bg')!;
        bg.setSiblingIndex(a.card.children.length - 1);
        a.card.setSiblingIndex(0);
        text.sync();
        text.detach();
        assert.equals(localBefore, localSnap(a.labels[0]), '重排後 detach，文字本地值要還原');
        assert.isTrue(a.labels[0].parent === a.card, '文字要回到卡下');

        const b = makeCard(host, 'B', 0, -100);
        const text2 = new CardTextLayer();
        text2.attach(asNode(b.card), asNode(layer));
        b.card.worldScale = new Vec3(2, 2, 1);
        text2.sync();
        b.card.isValid = false;
        text2.detach();
        assert.isTrue(b.labels.every((l) => l.parent === null), '卡銷毀後 detach，文字應銷毀不殘留');
    });

    return suite;
}
