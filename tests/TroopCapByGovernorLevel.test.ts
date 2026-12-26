/** 太守府每升一級，城市兵源上限 +600（Lv1 3000 → Lv5 5400）；舊存檔直接套用，現有兵不憑空增加。 */
import { assert, TestSuite } from './TestRunner';
import { troopCapOfLevel } from '../assets/scripts/core/systems/ResourceCap';
import { normalizeMilitaryReserve, regenMilitaryOneSeason, STARTER_MILITARY } from '../assets/scripts/core/systems/MilitaryReserve';
import { governorHallScreen } from '../assets/scripts/ui/coreux/GovernorHallLayout';
import { governorHallText } from '../assets/scripts/ui/coreux/GovernorHallText';

export function createTroopCapByGovernorLevelSuite(): TestSuite {
    const suite = new TestSuite('TroopCapByGovernorLevel');
    const old = { cityTroops: 2500, cityTroopsCap: 3000, recruitRegen: 750, food: 100, foodCap: 10000, woundedCamp: 0 };

    suite.test('各級上限 3000／3600／4200／4800／5400，超出範圍夾住', () => {
        assert.equals('3000,3600,4200,4800,5400', [1, 2, 3, 4, 5].map(troopCapOfLevel).join(','));
        assert.equals(3000, troopCapOfLevel(0));
        assert.equals(3000, troopCapOfLevel(NaN));
        assert.equals(5400, troopCapOfLevel(9));
    });

    suite.test('舊存檔高等級：上限直接變高，現有兵不變', () => {
        const r = normalizeMilitaryReserve(old, 5);
        assert.equals(5400, r.cityTroopsCap);
        assert.equals(2500, r.cityTroops);
        assert.equals(3000, normalizeMilitaryReserve(old).cityTroopsCap);
    });

    suite.test('超過 3000 的兵讀檔不被削掉；缺欄位不會補到上限', () => {
        assert.equals(5000, normalizeMilitaryReserve({ ...old, cityTroops: 5000 }, 5).cityTroops);
        assert.equals(STARTER_MILITARY.cityTroops, normalizeMilitaryReserve({ food: 1 }, 5).cityTroops);
        assert.equals(STARTER_MILITARY.cityTroops, normalizeMilitaryReserve(undefined, 5).cityTroops);
        assert.equals(5400, normalizeMilitaryReserve(undefined, 5).cityTroopsCap);
    });

    suite.test('回補量不變：Lv5 從 3000 每季 750，4 季補滿 5400', () => {
        let r = normalizeMilitaryReserve({ ...old, cityTroops: 3000 }, 5);
        r = regenMilitaryOneSeason(r, 3);
        assert.equals(5250, r.cityTroops);
        assert.equals(5400, regenMilitaryOneSeason(r, 1).cityTroops);
    });

    suite.test('GameSession：讀舊檔套用、升級生效時上限變高、現有兵不變、任務入帳不削兵', async () => {
        const { GameSession } = require('../assets/scripts/core/managers/GameSession');
        const session = new GameSession(3);
        session.debugAdjustMilitary('cityTroops', -500);
        await session.applySnapshot({ ...session.createSnapshot(), territoryLevel: 3, military: { ...old, cityTroops: 4000 } });
        assert.equals(4200, session.military.cityTroopsCap);
        assert.equals(4000, session.military.cityTroops);
        session._pendingTerritoryLevel = 4;
        session.applyPendingTerritoryUpgrade();
        assert.equals(4800, session.military.cityTroopsCap);
        assert.equals(4000, session.military.cityTroops);
        session._applyMissionLedger([{ kind: 'resource', res: 'troops', amount: 100 }], {});
        assert.equals(4100, session.military.cityTroops);
    });

    suite.test('升級預覽寫「兵源上限 +600」與前後數字', () => {
        const state = {
            snapshot: { population: 80000, morale: 60, gold: { base: 0, populationBonus: 0, policyModifier: 0 }, food: { base: 150, populationBonus: 30, policyModifier: 0 }, cityTroops: { current: 2250, cap: 3000, recruitPerTurn: 750 } },
            level: 1, pendingLevel: null, gold: 4620, food: 1850, seasonTask: null,
        };
        const words = governorHallScreen(1920, 1080, state, false, governorHallText()).items.flatMap((d) => d.k === 'text' ? [d.text] : []);
        for (const w of ['兵源上限 +600', '3,000', '3,600']) assert.isTrue(words.includes(w), `${w}: ${words.join('|')}`);
    });

    return suite;
}
