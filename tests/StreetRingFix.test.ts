// @spec-source → 1228-b 驗收建議 2、3：大街演出一次一段；送禮列轉向收起
import { assert, TestSuite } from './TestRunner';
import { Graphics, Node } from 'cc';
import { playRingAct } from '../assets/scripts/ui/life/cocos/LifeRingAct';

export function createStreetRingFixSuite(): TestSuite {
    const suite = new TestSuite('大街環形選單修正');
    const act = (parent: Node, onDone: () => void) => playRingAct({ parent, x: 0, y: 0, unit: 1, action: 'talk', onDone });

    suite.test('第二段開播，第一段直接收掉且不補收尾；收尾只跑一次', () => {
        // 別的測試可能換掉過 Graphics 假件，補上畫線常數
        const g = Graphics as any;
        g.LineCap ??= { BUTT: 0, ROUND: 1, SQUARE: 2 };
        g.LineJoin ??= { BEVEL: 0, ROUND: 1, MITER: 2 };
        // 共用假節點沒有擺位方法（以前靠別的測試順手補）：這裡自己補，跑完還原
        const proto = Node.prototype as any;
        const added = ['setPosition', 'setScale', 'addChild', 'setSiblingIndex'].filter((k) => !proto[k]);
        for (const k of added) proto[k] = () => undefined;
        try {
        const parent = new Node('street');
        let first = 0, second = 0;
        const a = act(parent, () => { first++; });
        // 假節點沒有銷毀：掛上去看第一段有沒有被收
        let destroyed = 0;
        Object.assign(a.root, { isValid: true, destroy: () => { destroyed++; } });
        const b = act(parent, () => { second++; });
        assert.equals(1, destroyed);
        // 假 tween 一開播就收尾，這裡只看收掉之後再點不會重複收尾
        const before = `${first},${second}`;
        a.skip();
        b.skip();
        b.skip();
        assert.equals(before, `${first},${second}`);
        } finally { for (const k of added) delete proto[k]; }
    });

    suite.test('大街接線：演出中點頭像先收尾；轉向收送禮列', () => {
        const src = require('fs').readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8') as string;
        const tap = src.slice(src.indexOf('private onAvatarTap('), src.indexOf('private isShopInterior('));
        assert.isTrue(tap.includes('if (this.ringAct) { this.ringAct.skip(); return; }'));
        assert.isTrue(/this\.closeSpotList\?\.\(\);\s*if \(this\.streetGift\) this\.closeStreetGift\(\);[^\n]*\s*this\.relayout\(\);/.test(src));
    });

    return suite;
}
