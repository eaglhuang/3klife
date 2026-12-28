import { TestSuite, assert } from './TestRunner';
import { IMPACT_FX_SPARE_MAX, ImpactFxSpares } from '../assets/scripts/battle/views/BoardImpactFxMaterial';

/** 棋盤閃光重用池（假物件；真 Cocos 的材質重用沒在這裡驗） */
export function createImpactFxSparesSuite(): TestSuite {
    const suite = new TestSuite('ImpactFxSpares');

    let made = 0, dead = 0;
    const make = () => {
        made += 1;
        return {
            node: { isValid: true, active: true, destroy() { this.isValid = false; dead += 1; } },
            material: { isValid: true, destroy() { this.isValid = false; } },
        };
    };

    suite.test('連續 40 次、同時最多 3 個：只建 3 組', () => {
        made = 0;
        const spares = new ImpactFxSpares<any, any>();
        for (let i = 0; i < 40; i++) {
            const live = [0, 1, 2].map(() => spares.take() ?? make());
            assert.isTrue(live.every((v) => v.node.active));
            for (const v of live) assert.isTrue(spares.keep(v));
        }
        assert.equals(made, 3);
        assert.equals(spares.size, 3);
    });

    suite.test('超過上限不收；drain 銷毀節點並釋放材質', () => {
        dead = 0;
        const spares = new ImpactFxSpares<any, any>();
        const views = Array.from({ length: IMPACT_FX_SPARE_MAX + 2 }, make);
        const materials = views.map((v) => v.material);
        const kept = views.filter((v) => spares.keep(v)).length;
        assert.equals(kept, IMPACT_FX_SPARE_MAX);
        spares.drain();
        assert.equals(dead, IMPACT_FX_SPARE_MAX);
        assert.equals(materials.filter((m) => !m.isValid).length, IMPACT_FX_SPARE_MAX);
        assert.equals(spares.size, 0);
    });

    suite.test('已被外部銷毀的節點不會再拿出來用', () => {
        const spares = new ImpactFxSpares<any, any>();
        const view = make();
        const material = view.material;
        spares.keep(view);
        (spares as any)._items[0].node.isValid = false;
        assert.equals(spares.take(), null);
        assert.equals(material.isValid, false);
    });

    return suite;
}
