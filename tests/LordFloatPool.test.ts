/** 諸侯來訪數值飄字走共用節點池：連飄 20 次不累積節點。 */
import { assert, TestSuite } from './TestRunner';

export function createLordFloatPoolSuite(): TestSuite {
    const suite = new TestSuite('諸侯來訪飄字節點池');
    suite.test('飄 20 次後只建過同時出現的那幾個節點，且全部歸還', () => {
        const cc = require('cc');
        const { LordInteractionPanel } = require('../assets/scripts/ui/components/LordInteractionPanel');
        const nodes = require('../assets/scripts/ui/kit/UiKitNodes');
        const done: Array<() => void> = [];
        const saved = { tween: cc.tween, stop: cc.Tween.stopAllByTarget, place: nodes.uiPlace, write: nodes.uiWrite };
        const hadHex = 'fromHEX' in cc.Color.prototype;
        if (!hadHex) cc.Color.prototype.fromHEX = function () { return this; };
        cc.tween = () => ({ by() { return this; }, call(fn: () => void) { done.push(fn); return this; }, start() { return this; } });
        cc.Tween.stopAllByTarget = () => undefined;
        nodes.uiPlace = () => undefined;
        nodes.uiWrite = () => undefined;
        try {
            const panel = Object.create(LordInteractionPanel.prototype);
            const { PageNodePool } = require('../assets/scripts/ui/core/PageNodePool');
            let built = 0;
            const fakeTag = () => ({
                isValid: true, active: true, angle: 0, name: '',
                setScale() { /* no-op */ }, removeFromParent() { /* no-op */ }, destroy() { /* no-op */ }, off() { /* no-op */ },
                getComponent: () => ({ clear() { /* no-op */ }, roundRect() { /* no-op */ }, fill() { /* no-op */ } }),
                getChildByName: () => ({ getComponent: () => ({}) }),
            });
            panel._tags = new PageNodePool(() => { built++; return fakeTag(); });
            panel._buttons = [];
            panel.node = { addChild() { /* no-op */ } };
            panel._floats = (count: number) => ({ row: false, tags: Array.from({ length: count }, () => ({ x: 0, y: 0, w: 100, h: 40 })) });
            for (let i = 0; i < 20; i++) {
                panel.showFloatLines([{ text: '忠誠 +1', positive: true }, { text: '金 -10', positive: false }]);
                done.splice(0).forEach((fn) => fn());
                assert.equals(0, panel._tags.liveCount, `第 ${i + 1} 次飄完應全部歸還`);
            }
            assert.equals(2, built, '只該建兩個節點');
            panel._tags.clear();
            assert.equals(0, panel._tags.freeCount);
        } finally {
            if (!hadHex) delete cc.Color.prototype.fromHEX;
            cc.tween = saved.tween;
            cc.Tween.stopAllByTarget = saved.stop;
            nodes.uiPlace = saved.place;
            nodes.uiWrite = saved.write;
        }
    });
    return suite;
}
