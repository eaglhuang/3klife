/**
 * SlowSaveDoubleTapQuickResolve.test.ts — 存檔還在寫時連點兩下「極速決戰」：只放行一次、扣一張軍令狀
 */
import { assert, TestSuite } from './TestRunner';
import { slowSaveRig } from './helpers/slowSaveRig';
import { resetQuickResolveConfig, DEFAULT_QUICK_RESOLVE_CONFIG } from '../assets/scripts/core/systems/QuickResolveGate';

const WRIT = DEFAULT_QUICK_RESOLVE_CONFIG.writItemId;
const STAGE = { id: 'stage-a', battleKind: 'field', allowQuickResolve: 'always' };
const DAY = Date.UTC(2026, 0, 2, 4);

export function createSlowSaveDoubleTapQuickResolveSuite(): TestSuite {
    const suite = new TestSuite('存檔中連點：極速決戰');

    suite.test('免費次數用完後連點兩下：只放行一次、只扣 1 張', async () => {
        resetQuickResolveConfig();
        const r = slowSaveRig();
        await r.session.addItem(WRIT, 3);
        for (let i = 0; i < 3; i++) assert.isTrue(await r.session.spendQuickResolveUse(STAGE, DAY));
        const saving = r.startSlowSave();
        const results = await Promise.all([r.session.spendQuickResolveUse(STAGE, DAY), r.session.spendQuickResolveUse(STAGE, DAY)]);
        await saving;
        assert.equals('true,false', results.join());
        assert.equals(2, r.session.itemCount(WRIT));
    });

    suite.test('免費次數也一樣：連點兩下只放行一次', async () => {
        resetQuickResolveConfig();
        const r = slowSaveRig();
        const saving = r.startSlowSave();
        const results = await Promise.all([r.session.spendQuickResolveUse(STAGE, DAY), r.session.spendQuickResolveUse(STAGE, DAY)]);
        await saving;
        assert.equals('true,false', results.join());
        assert.equals(1, r.session.quickResolveUsedToday(DAY));
    });

    return suite;
}
