/**
 * AcademySummerCamp.test.ts — 夏訓（避暑講學）純邏輯單元測試：JSON 數值、方針倍率、精力門檻、連練回合、舊存檔讀取。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SUMMER_CAMP_POLICIES,
    applySummerCampGain,
    canStartSummerCamp,
    readSummerCampState,
    recordSummerCampTurn,
    startSummerCamp,
    summerCampMultiplierPct,
    summerCampRequiredEnergy,
    summerCampRules,
    summerCampTotalEnergyCost,
    isSummerCampComplete,
} from '../assets/scripts/core/systems/nurture/AcademySummerCamp';

export function createAcademySummerCampSuite(): TestSuite {
    const suite = new TestSuite('AcademySummerCamp');

    suite.test('JSON 數值：4 回合、每回合精力 8、全程不低於 50，四方針順序固定', () => {
        const rules = summerCampRules();
        assert.equals(4, rules.turns);
        assert.equals(8, rules.energyCostPerTurn);
        assert.equals(50, rules.energyFloor);
        assert.equals(4, ACADEMY_SUMMER_CAMP_POLICIES.length);
        assert.equals('WEN', ACADEMY_SUMMER_CAMP_POLICIES[0]);
        assert.equals('WU', ACADEMY_SUMMER_CAMP_POLICIES[1]);
        assert.equals('YOUXUE', ACADEMY_SUMMER_CAMP_POLICIES[2]);
        assert.equals('BALANCED', ACADEMY_SUMMER_CAMP_POLICIES[3]);
    });

    suite.test('文院：智、政 ×1.5，其他 ×0.8', () => {
        assert.equals(150, summerCampMultiplierPct('WEN', 'int'));
        assert.equals(150, summerCampMultiplierPct('WEN', 'pol'));
        assert.equals(80, summerCampMultiplierPct('WEN', 'str'));
        assert.equals(80, summerCampMultiplierPct('WEN', 'cha'));
    });

    suite.test('武館：力、統 ×1.5，其他 ×0.8', () => {
        assert.equals(150, summerCampMultiplierPct('WU', 'str'));
        assert.equals(150, summerCampMultiplierPct('WU', 'lea'));
        assert.equals(80, summerCampMultiplierPct('WU', 'int'));
    });

    suite.test('遊學：魅 ×1.5，其他 ×1.0，附帶一次出遊事件', () => {
        assert.equals(150, summerCampMultiplierPct('YOUXUE', 'cha'));
        assert.equals(100, summerCampMultiplierPct('YOUXUE', 'pol'));
        assert.equals(1, summerCampRules().policies.YOUXUE.outingEvents);
        assert.equals(0, summerCampRules().policies.WEN.outingEvents);
    });

    suite.test('均衡：五維全部 ×1.2', () => {
        for (const stat of ['str', 'lea', 'int', 'pol', 'cha'] as const) {
            assert.equals(120, summerCampMultiplierPct('BALANCED', stat));
        }
    });

    suite.test('applySummerCampGain 無條件捨去，負數與非有限數視為 0', () => {
        assert.equals(150, applySummerCampGain(100, 'WEN', 'int'));
        assert.equals(5, applySummerCampGain(7, 'WEN', 'str'));
        assert.equals(0, applySummerCampGain(-10, 'WU', 'str'));
        assert.equals(0, applySummerCampGain(Number.NaN, 'WU', 'str'));
        assert.equals(0, applySummerCampGain(0, 'BALANCED', 'cha'));
    });

    suite.test('精力門檻：全程消耗 32，起始需 82，剛好 82 可開始、81 不可', () => {
        assert.equals(32, summerCampTotalEnergyCost());
        assert.equals(82, summerCampRequiredEnergy());
        assert.isTrue(canStartSummerCamp(82).ok);
        assert.isFalse(canStartSummerCamp(81).ok);
        assert.equals(82, canStartSummerCamp(100).requiredEnergy);
        assert.isFalse(canStartSummerCamp(Number.NaN).ok);
    });

    suite.test('startSummerCamp 建立 0 回合狀態，出遊事件次數依方針', () => {
        const youxue = startSummerCamp('YOUXUE');
        assert.equals(0, youxue.turnsDone);
        assert.equals('YOUXUE', youxue.policy);
        assert.equals(1, youxue.outingEventsLeft);
        assert.equals(0, startSummerCamp('WU').outingEventsLeft);
    });

    suite.test('連練 4 回合後完成，超過回合數不再累加', () => {
        let s = startSummerCamp('WU');
        for (let i = 0; i < 3; i++) {
            s = recordSummerCampTurn(s);
            assert.isFalse(isSummerCampComplete(s));
        }
        s = recordSummerCampTurn(s);
        assert.equals(4, s.turnsDone);
        assert.isTrue(isSummerCampComplete(s));
        const again = recordSummerCampTurn(s);
        assert.equals(4, again.turnsDone);
        assert.isTrue(again === s, '完成後應原樣回傳');
    });

    suite.test('recordSummerCampTurn 不改動原物件', () => {
        const s = startSummerCamp('WEN');
        const next = recordSummerCampTurn(s);
        assert.equals(0, s.turnsDone);
        assert.equals(1, next.turnsDone);
    });

    suite.test('readSummerCampState：缺值、型別錯誤或未知方針回 null（舊存檔視為沒有夏訓）', () => {
        assert.isTrue(readSummerCampState(undefined) === null);
        assert.isTrue(readSummerCampState(null) === null);
        assert.isTrue(readSummerCampState('WEN') === null);
        assert.isTrue(readSummerCampState({ policy: 'NOPE', turnsDone: 1 }) === null);
    });

    suite.test('readSummerCampState：合法值保留，數字夾在範圍內', () => {
        const ok = readSummerCampState({ policy: 'YOUXUE', turnsDone: 2, outingEventsLeft: 1 });
        assert.isTrue(ok !== null);
        assert.equals(2, ok!.turnsDone);
        assert.equals(1, ok!.outingEventsLeft);

        const clamped = readSummerCampState({ policy: 'WEN', turnsDone: 99, outingEventsLeft: 5 });
        assert.equals(4, clamped!.turnsDone);
        assert.equals(0, clamped!.outingEventsLeft);

        const negative = readSummerCampState({ policy: 'WU', turnsDone: -3 });
        assert.equals(0, negative!.turnsDone);
        assert.equals(0, negative!.outingEventsLeft);
    });

    return suite;
}
