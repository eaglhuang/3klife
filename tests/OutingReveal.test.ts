/**
 * OutingReveal.test.ts — 伏筆→揭曉引擎（PROG-2-12590）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    counterModifier, enemyUnitFor, playerUnitFromTags, revealRate, writeForeshadow,
} from '../assets/scripts/core/outing/OutingReveal';

export function createOutingRevealSuite(): TestSuite {
    const suite = new TestSuite('OutingReveal (伏筆→揭曉)');

    suite.test('伏筆最多 2 個、去重、不改原陣列', () => {
        const base = ['a'];
        const r = writeForeshadow(base, ['a', 'b', 'c']);
        assert.equals('a,b', r.join(','));
        assert.equals(1, base.length);
        assert.equals('a,b', writeForeshadow(r, ['z']).join(','));
    });

    suite.test('剋制 +25%、被剋 -25%、同兵種 0、無兵種 0', () => {
        assert.equals(0.25, counterModifier('spear', 'cavalry'));
        assert.equals(0.25, counterModifier('cavalry', 'archer'));
        assert.equals(0.25, counterModifier('archer', 'spear'));
        assert.equals(-0.25, counterModifier('cavalry', 'spear'));
        assert.equals(0, counterModifier('spear', 'spear'));
        assert.equals(0, counterModifier(null, 'spear'));
    });

    suite.test('同種子敵方兵種固定；不同卡會有變化', () => {
        assert.equals(enemyUnitFor('m#s', 'H02'), enemyUnitFor('m#s', 'H02'));
        const seen: Record<string, boolean> = {};
        for (let i = 0; i < 60; i++) seen[enemyUnitFor(`m${i}#s`, 'H02')] = true;
        assert.equals(3, Object.keys(seen).length);
    });

    suite.test('讀兵種標記；揭曉成功率含修正並夾範圍', () => {
        assert.equals('cavalry', playerUnitFromTags(['x', 'unit:cavalry']) as string);
        assert.isTrue(playerUnitFromTags(['x']) === null);
        const enemy = enemyUnitFor('m#s', 'H02');
        const beats: Record<string, string> = { cavalry: 'archer', spear: 'cavalry', archer: 'spear' };
        const mine = beats[enemy]; // 我方被敵方剋
        const countered = revealRate(0.6, ['unit:' + mine], 'm#s', 'H02');
        assert.equals(-0.25, countered.modifier);
        assert.equals(35, Math.round(countered.rate * 100));
        assert.equals(90, Math.round(revealRate(0.9, [], 'm#s', 'H02').rate * 100));
    });

    return suite;
}
