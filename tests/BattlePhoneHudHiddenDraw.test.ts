import { TestSuite, assert } from './TestRunner';

/** 直屏版藏起來的舊元件要停畫（假節點；繪製次數是另外在公開版模擬量的） */
export function createBattlePhoneHudHiddenDrawSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneHudHiddenDraw');

    function setup(opacity: number) {
        const { BattlePhoneHud } = require('../assets/scripts/ui/components/BattlePhoneHud');
        const op = { opacity };
        const node: any = {
            isValid: true, scale: { x: 1, clone: () => ({ x: 1 }) },
            setScale: (x: any) => { node.scale.x = typeof x === 'number' ? x : x.x; },
            getComponent: () => op,
        };
        const self = Object.assign(Object.create(BattlePhoneHud.prototype), { _hiddenScales: new Map(), _hiddenOpacity: new Map() });
        return { self, node, op };
    }

    suite.test('藏起來透明度 0；別人放回 255 下一拍再蓋掉；還原回原值', () => {
        const { self, node, op } = setup(200);
        self._hide(node);
        assert.equals(op.opacity, 0);
        assert.equals(node.scale.x, 0);
        op.opacity = 255;
        self._hide(node);
        assert.equals(op.opacity, 0);
        self._unhide();
        assert.equals(op.opacity, 200);
        assert.equals(node.scale.x, 1);
    });

    suite.test('演出中（已是 0）才藏：回桌機版不會一直看不見', () => {
        const { self, node, op } = setup(0);
        self._hide(node);
        self._unhide();
        assert.equals(op.opacity, 255);
    });

    return suite;
}
