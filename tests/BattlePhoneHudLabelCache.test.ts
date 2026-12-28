import { TestSuite, assert } from './TestRunner';

/** 戰場直屏資訊列的文字走點陣快取（假引擎：只看有沒有設；繪製次數是另外在公開版量的） */
export function createBattlePhoneHudLabelCacheSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneHudLabelCache');

    suite.test('新建的文字設成 BITMAP', () => {
        const cc = require('cc');
        const had = cc.Label.CacheMode;
        cc.Label.CacheMode = { NONE: 0, BITMAP: 1, CHAR: 2 };
        try {
            const { BattlePhoneHud } = require('../assets/scripts/ui/components/BattlePhoneHud');
            let label: any = null;
            const transform = { setContentSize: () => undefined };
            const node = {
                getComponent: (t: unknown) => (t === cc.Label ? label : transform),
                addComponent: () => (label = { cacheMode: 0 }),
                setPosition: () => undefined,
            };
            const box = { x: 0, y: 0, w: 10, h: 10 };
            const made = (BattlePhoneHud.prototype as any)._text.call({ _child: () => node }, {}, 'Own', { unitsPerPx: 1 }, box, box, 12, {});
            assert.equals(made.cacheMode, 1);
        } finally {
            cc.Label.CacheMode = had;
        }
    });

    return suite;
}
