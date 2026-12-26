// 說明卡反覆開關：父節點的尺寸監聽不可越積越多（假節點，不等於真 Cocos）
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

export function createLifeHowToCardListenerSuite(): TestSuite {
    const suite = new TestSuite('說明卡監聽不累積');

    const run = (closeEach: boolean): number => {
        const { Node } = require('cc');
        const proto = Node.prototype as any;
        // 原本沒有的屬性要刪掉、不是設成 undefined，否則後面的測試補不上假引擎成員
        const saved = { destroy: Object.getOwnPropertyDescriptor(proto, 'destroy'), isValid: Object.getOwnPropertyDescriptor(proto, 'isValid') };
        proto.destroy = function (this: any): void {
            this._dead = true;
            if (this.parent) this.parent.children = this.parent.children.filter((c: any) => c !== this);
        };
        Object.defineProperty(proto, 'isValid', { configurable: true, get(this: any) { return !this._dead; }, set() { /* stub */ } });
        const kit = require('../assets/scripts/ui/life/cocos/LifeUiKit');
        const taps: Array<{ name: string; tap: () => void }> = [];
        const names = ['newUiNode', 'makeBox', 'makeLabel', 'placeBox', 'fitLabel', 'onTapButton'];
        const original = Object.fromEntries(names.map((n) => [n, kit[n]]));
        const make = (name: string, parent: any): any => {
            const node = new Node(name);
            node.parent = parent;
            parent.children.push(node);
            return node;
        };
        kit.newUiNode = make;
        kit.makeBox = (parent: any, name: string) => make(name, parent);
        kit.makeLabel = (parent: any, name: string) => { const node = make(name, parent); node.setPosition = () => undefined; return { node, string: '' }; };
        kit.placeBox = () => undefined;
        kit.fitLabel = () => undefined;
        kit.onTapButton = (node: any, tap: () => void) => { taps.push({ name: node.name, tap }); };
        try {
            const { openHowToCard } = require('../assets/scripts/ui/life/cocos/LifeHowToCard');
            const parent: any = new Node('panel');
            for (let i = 0; i < 20; i++) {
                openHowToCard(parent, 800, 600, { lines: ['t', 'a'], okText: 'ok' });
                if (closeEach) taps.filter((t) => t.name === 'Ok').pop()!.tap();
            }
            return parent._events.get(Node.EventType.SIZE_CHANGED)?.length ?? 0;
        } finally {
            Object.assign(kit, original);
            if (saved.destroy) Object.defineProperty(proto, 'destroy', saved.destroy);
            else delete proto.destroy;
            if (saved.isValid) Object.defineProperty(proto, 'isValid', saved.isValid);
            else delete proto.isValid;
        }
    };

    suite.test('開 20 次、每次按知道了：不留監聽', () => { assert.equals(0, run(true)); });
    suite.test('沒關就重開 20 次：只留目前這張的一個', () => { assert.equals(1, run(false)); });

    return suite;
}
