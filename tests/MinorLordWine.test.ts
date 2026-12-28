import { TestSuite, assert } from './TestRunner';
import { LordLineService } from '../assets/scripts/core/dialogue/LordLineService';
import { setActualAgeSource, setHouseholdAdultSource } from '../assets/scripts/core/systems/AdultGate';
const zh = require('../assets/resources/data/dialogue/lord-lines/zh-TW.json');

export function createMinorLordWineSuite(): TestSuite {
    const suite = new TestSuite('MinorLordWine');
    suite.test('諸侯來訪：未成年當家聽不到酒句', async () => {
        setActualAgeSource(() => 40);
        setHouseholdAdultSource(() => false);
        let i = 0;
        const svc = new LordLineService({ loader: { load: async () => zh, release: () => {} }, locale: () => 'zh-TW', random: () => (i++ % 97) / 97 });
        await svc.ensure();
        for (const [lord, kinds] of Object.entries<any>(zh.lords)) {
            for (const kind of Object.keys(kinds)) {
                for (const phase of ['opening', 'accept', 'reject'] as const) {
                    for (let n = 0; n < 12; n++) assert.isFalse(/酒/.test(svc.pick(lord, kind, phase) ?? ''), `${lord}/${kind}/${phase}`);
                }
            }
        }
        setActualAgeSource(null);
        setHouseholdAdultSource(null);
    });
    return suite;
}
