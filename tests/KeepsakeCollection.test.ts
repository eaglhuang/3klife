import assert from 'node:assert/strict';
import {
    buildKeepsakeCollections,
    keepsakeBonus,
    keepsakeProgress,
    planKeepsakeUnlocks,
    type KeepsakeThemeDef,
} from '../assets/scripts/shared/collection/KeepsakeCollection';
import { TestSuite } from './TestRunner';

const theme = (themeId: string, value: number): KeepsakeThemeDef => ({
    themeId,
    entries: [
        { entryId: `${themeId}-a`, rarity: 'common', unlockOn: 'e.a' },
        { entryId: `${themeId}-b`, rarity: 'common', unlockOn: 'e.b' },
        { entryId: `${themeId}-x`, rarity: 'rare', unlockOn: 'e.a', countsTowardFull: false },
    ],
    halfRewardId: '',
    fullRewardId: '',
    fullBonuses: [{ category: 'troopAttack', key: 'cavalry', value }],
});
const stateOf = (unlocked: Record<string, string[]>) => ({ unlocked, claimed: {} });

export function createKeepsakeCollectionSuite(): TestSuite {
    const suite = new TestSuite('KeepsakeCollection');

    suite.test('不列入集滿的藏品另成一本，主冊固定兩階', () => {
        const defs = buildKeepsakeCollections([theme('t', 0)]);
        assert.deepEqual(defs.map((d) => d.collectionId), ['t', 't_extra']);
        assert.equal(defs[0].entries.length, 2);
        assert.deepEqual(defs[0].tiers.map((t) => t.ratio), [0.5, 1]);
        assert.equal(defs[1].tiers.length, 0);
    });

    suite.test('解鎖事件：寫到對應的冊，已解鎖略過', () => {
        const themes = [theme('t', 0)];
        assert.deepEqual(planKeepsakeUnlocks(themes, stateOf({ t: ['t-a'] }), 'e.a'), [{ collectionId: 't_extra', entryId: 't-x' }]);
        assert.deepEqual(planKeepsakeUnlocks(themes, stateOf({}), 'none'), []);
    });

    suite.test('集半／集滿：額外款與殘留條目不算', () => {
        const half = keepsakeProgress(stateOf({ t: ['t-a', 'old'], t_extra: ['t-x'] }), theme('t', 0));
        assert.deepEqual([half.unlockedCount, half.half, half.full], [1, true, false]);
        assert.equal(keepsakeProgress(stateOf({ t: ['t-a', 't-b'] }), theme('t', 0)).full, true);
    });

    suite.test('加成：只相加、套上限、未定不生效', () => {
        const themes = [theme('t', 2), theme('u', 3)];
        const state = stateOf({ t: ['t-a', 't-b'], u: ['u-a', 'u-b'] });
        assert.deepEqual(keepsakeBonus(themes, state, 'troopAttack', 'cavalry', { troopAttack: 4 }), { raw: 5, value: 4, cap: 4, atCap: true });
        assert.equal(keepsakeBonus(themes, state, 'troopAttack', 'cavalry', {}).value, 0);
        assert.equal(keepsakeBonus(themes, state, 'troopAttack', 'archer', { troopAttack: 4 }).raw, 0);
        assert.equal(keepsakeBonus(themes, stateOf({ t: ['t-a'] }), 'troopAttack', 'cavalry', { troopAttack: 4 }).raw, 0);
    });

    return suite;
}
