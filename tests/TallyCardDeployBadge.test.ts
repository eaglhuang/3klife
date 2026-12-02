import { TestSuite, assert } from './TestRunner';
import { createSortieState, type SortieState, type SortieUnitRecord } from '../assets/scripts/core/systems/SortieDeploy';
import { deployShortBand, describeDeployShortfall } from '../assets/scripts/core/systems/SortieDeployScripts';
import { resolveTallyDeployBadges } from '../assets/scripts/core/systems/TallyCardDeployBadge';

function unit(id: string, isElite: boolean): SortieUnitRecord {
    return { unitId: id, troopCost: 10, currentTroops: 10, isElite, retired: false };
}
function stateWith(patch: Partial<SortieState>): SortieState {
    return { ...createSortieState({ commandCapacity: 9000, cityTroops: 9000, food: 500 }), ...patch };
}
const fourElites = (): SortieState => stateWith({
    units: Object.fromEntries([1, 2, 3, 4].map((i) => [`e${i}`, unit(`e${i}`, true)])),
});

export function createTallyCardDeployBadgeSuite(): TestSuite {
    const suite = new TestSuite('TallyCardDeployBadge');

    suite.test('Ready：什麼都沒有，無小標、不灰', () => {
        const r = resolveTallyDeployBadges({ shortfall: describeDeployShortfall(stateWith({}), { troopType: 'infantry' }) });
        assert.equals('Ready', r.state);
        assert.equals(0, r.tags.length);
        assert.equals(false, r.grayed);
    });

    suite.test('FoodShort：糧不夠掛糧草不足小標並灰態', () => {
        const r = resolveTallyDeployBadges({ shortfall: describeDeployShortfall(stateWith({ food: 0 }), { troopType: 'infantry' }) });
        assert.equals('FoodShort', r.state);
        assert.equals('FOOD_SHORT', r.reasonCode);
        assert.equals('ui.tally.state.food_short', r.tags[0].key);
        assert.equals(true, r.grayed);
    });

    suite.test('CapFull：精銳名額滿（場上總數未滿）→ eliteCapFull，缺額帶改用精銳已滿', () => {
        const sf = describeDeployShortfall(fourElites(), { troopType: 'cavalry' });
        assert.equals(true, sf.eliteCapFull === true);
        assert.equals('battle.deploy.short.eliteCap', deployShortBand(sf)[0].key);
        const r = resolveTallyDeployBadges({ shortfall: sf });
        assert.equals('CapFull', r.state);
        assert.equals('ELITE_CAP_FULL', r.reasonCode);
        assert.equals(1, r.tags.length);
    });

    suite.test('普通兵不受精銳名額影響', () => {
        const sf = describeDeployShortfall(fourElites(), { troopType: 'infantry' });
        assert.equals(false, sf.eliteCapFull === true);
        assert.equals('ok', sf.kind);
    });

    suite.test('場上總數滿：維持「場上已滿」，不標 Cap Full', () => {
        const sf = describeDeployShortfall(stateWith({ fieldUnitLimit: 1, units: { a: unit('a', false) } }), { troopType: 'cavalry' });
        assert.equals(false, sf.eliteCapFull === true);
        assert.equals('battle.deploy.short.field', deployShortBand(sf)[0].key);
    });

    suite.test('Downgrade：允許降級時 Cap Full 之外再掛降級小標，且不灰', () => {
        const sf = describeDeployShortfall(fourElites(), { troopType: 'cavalry' });
        const r = resolveTallyDeployBadges({ shortfall: sf, downgradeAllowed: true });
        assert.equals('Downgrade', r.state);
        assert.equals('DOWNGRADE_TO_MILITIA', r.reasonCode);
        assert.equals(2, r.tags.length);
        assert.equals(false, r.grayed);
    });

    suite.test('SetActive：套裝成立掛小標、不灰；與糧不足並存時糧不足為主狀態', () => {
        const a = resolveTallyDeployBadges({ setActive: true });
        assert.equals('SetActive', a.state);
        assert.equals(false, a.grayed);
        const b = resolveTallyDeployBadges({ setActive: true, shortfall: describeDeployShortfall(stateWith({ food: 0 }), { troopType: 'infantry' }) });
        assert.equals('FoodShort', b.state);
        assert.equals(2, b.tags.length);
    });

    suite.test('Locked：三種原因各自文案，優先序最高並灰態', () => {
        for (const [reason, key] of [['SOURCE_PENDING', 'source_pending'], ['TALLY_UNEQUIPPED', 'unequipped'], ['AI_RESERVED', 'ai_reserved']] as const) {
            const r = resolveTallyDeployBadges({ lockReason: reason, setActive: true });
            assert.equals('Locked', r.state);
            assert.equals(reason, r.reasonCode);
            assert.equals(`ui.tally.state.locked.${key}`, r.tags[0].key);
            assert.equals(true, r.grayed);
        }
    });

    return suite;
}
