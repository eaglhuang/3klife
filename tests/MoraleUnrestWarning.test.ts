import { TestSuite, assert } from './TestRunner';
import { lowMoraleStreakOf, moraleUnrestViewOf, moraleWarnMode } from '../assets/scripts/core/systems/MoraleUnrestWarning';
import { governorHallScreen, type GovernorHallState } from '../assets/scripts/ui/coreux/GovernorHallLayout';
import { governorHallText } from '../assets/scripts/ui/coreux/GovernorHallText';
import { moraleWarnBody, moraleWarnLine } from '../assets/scripts/ui/coreux/MoraleWarning';
import rule from '../assets/resources/data/morale-unrest-warning.json';

export function createMoraleUnrestWarningSuite(): TestSuite {
    const suite = new TestSuite('MoraleUnrestWarning 民心預警');

    suite.test('連續季數只算最後面低於門檻的；沒紀錄是 null', () => {
        assert.equals(null, lowMoraleStreakOf(null, 60));
        assert.equals(2, lowMoraleStreakOf([30, 70, 59, 40], 60));
        assert.equals(0, lowMoraleStreakOf([40, 60], 60));
    });

    suite.test('第 2 季警告、第 3 季到條件；不低於門檻不顯示', () => {
        assert.equals(null, moraleUnrestViewOf(60, [50], rule));
        assert.equals('low', moraleUnrestViewOf(45, null, rule)!.level);
        assert.equals('low', moraleUnrestViewOf(45, [45], rule)!.level);
        const warn = moraleUnrestViewOf(45, [50, 45], rule)!;
        assert.equals('warn', warn.level);
        assert.equals(1, warn.seasonsLeft);
        assert.equals('due', moraleUnrestViewOf(45, [50, 45, 40], rule)!.level);
        assert.isTrue(moraleWarnLine(warn).indexOf('1 季') >= 0);
        assert.isTrue(moraleWarnBody(warn).indexOf('連續 2 季') >= 0);
    });

    suite.test('只有預覽版帶參數才開', () => {
        assert.equals('off', moraleWarnMode(true, ''));
        assert.equals('off', moraleWarnMode(false, '?moraleWarn=1'));
        assert.equals('on', moraleWarnMode(true, '?moraleWarn=1'));
        assert.equals('demo', moraleWarnMode(true, '?moraleWarnDemo=1'));
    });

    suite.test('太守府民心格下面那行換成預警；沒給就照舊', () => {
        const base: GovernorHallState = {
            snapshot: { population: 100, morale: 45, gold: null, food: { base: 0, populationBonus: 0, policyModifier: 0 }, cityTroops: { current: 0, cap: 0, recruitPerTurn: 0 } },
            level: 1, pendingLevel: null, gold: 0, food: 0, seasonTask: null,
        };
        const view = moraleUnrestViewOf(45, null, rule)!;
        const has = (s: GovernorHallState): boolean =>
            governorHallScreen(844, 390, s, false, governorHallText()).items.some((i) => i.k === 'text' && i.text === moraleWarnLine(view));
        assert.isFalse(has(base));
        assert.isTrue(has({ ...base, unrest: { view, line: moraleWarnLine(view) } }));
    });

    return suite;
}
