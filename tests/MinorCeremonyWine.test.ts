import { TestSuite, assert } from './TestRunner';
import { safeCrowdLine } from '../assets/scripts/core/systems/YearEndCeremonyCrowd';
import { setActualAgeSource } from '../assets/scripts/core/systems/AdultGate';
const zh = require('../assets/resources/i18n/zh-TW.json');

export function createMinorCeremonyWineSuite(): TestSuite {
    const suite = new TestSuite('MinorCeremonyWine');
    const t = (key: string): string => key.split('.').reduce((o: any, k) => o?.[k], zh) ?? zh[key];
    suite.test('歲末觀禮：未成年與年齡不明換成無酒句', () => {
        setActualAgeSource((id) => (id === 'adult' ? 30 : id === 'kid' ? 15 : undefined));
        for (const key of ['ui.ceremony.crowd.win.3', 'ui.ceremony.crowd_oath_congrats.1', 'ui.ceremony.crowd_oath_congrats.2']) {
            assert.isTrue(/酒/.test(t(key)), key);
            for (const id of ['kid', 'unknown']) assert.isFalse(/酒/.test(safeCrowdLine(t(key), key, id, t)), key);
            assert.equals(t(key), safeCrowdLine(t(key), key, 'adult', t));
        }
        setActualAgeSource(null);
    });
    return suite;
}
