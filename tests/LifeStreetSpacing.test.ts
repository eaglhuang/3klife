/**
 * LifeStreetSpacing.test.ts — 大街上武將不重疊（站位 x 撞在一起時錯開，純函式）
 *
 * 鎖住：撞到的會錯開到至少 minGap；已經散開的不動；推出右界會往左回推；同 x 的兩人分開。
 */
import { assert, TestSuite } from './TestRunner';
import { separateStandX } from '../assets/scripts/ui/life/LifeStreetSpacing';

export function createLifeStreetSpacingSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSpacing（大街武將不重疊）');

    suite.test('同一個 x 的兩人會錯開到至少 minGap，相對次序不變', () => {
        const out = separateStandX([{ id: 'a', x: 100 }, { id: 'b', x: 100 }], 40, 0, 500);
        assert.isTrue(out.b - out.a >= 40);
        assert.isTrue(out.a === 100);
    });

    suite.test('已經散開的站位完全不動', () => {
        const out = separateStandX([{ id: 'a', x: 10 }, { id: 'b', x: 80 }, { id: 'c', x: 200 }], 40, 0, 500);
        assert.isTrue(out.a === 10 && out.b === 80 && out.c === 200);
    });

    suite.test('連續三人擠在一起：依序排開，每相鄰至少 minGap', () => {
        const out = separateStandX([{ id: 'a', x: 50 }, { id: 'b', x: 52 }, { id: 'c', x: 55 }], 30, 0, 500);
        assert.isTrue(out.b - out.a >= 30);
        assert.isTrue(out.c - out.b >= 30);
    });

    suite.test('推出右界時整排往左回推，不超過 hi', () => {
        const out = separateStandX([{ id: 'a', x: 480 }, { id: 'b', x: 490 }], 40, 0, 500);
        assert.isTrue(out.b <= 500);
        assert.isTrue(out.b - out.a >= 40);
    });

    suite.test('人數不足、minGap 為 0 或 hi<lo 時原樣回傳', () => {
        const one = separateStandX([{ id: 'a', x: 5 }], 40, 0, 500);
        assert.isTrue(one.a === 5);
        const same = separateStandX([{ id: 'a', x: 5 }, { id: 'b', x: 5 }], 0, 0, 500);
        assert.isTrue(same.a === 5 && same.b === 5);
    });

    return suite;
}
