/**
 * OathBanquetGuard.test.ts — 結義堂擺酒：好感已滿不扣酒；要停手滿 800ms 再按才開酒
 */
import { assert, TestSuite } from './TestRunner';
import { OathHallController } from '../assets/scripts/ui/core/OathHallController';
import { holdBanquet } from '../assets/scripts/core/systems/WineBanquet';
import { DEFAULT_OATH_CONFIG as OATH_CONFIG_DEFAULT } from '../assets/scripts/core/systems/OathConfig';

function rig(affinity = 0) {
    const state = { now: 1000, affinity, drinks: [] as string[], wine: 5 };
    const ctrl = new OathHallController({
        now: () => state.now,
        lead: () => 'a', nameOf: (id) => id, candidates: () => [{ id: 'b', name: 'b' }, { id: 'c', name: 'c' }],
        affinity: () => state.affinity, sworn: () => ({ pacts: [], severedPairs: [] }), config: () => OATH_CONFIG_DEFAULT,
        itemCount: () => state.wine,
        formPact: async () => ({ ok: false, reason: 'member-count' }) as never,
        sever: async () => ({ ok: false, reason: 'not-sworn' }) as never,
        banquet: async (wine, _host, guest) => {
            state.drinks.push(`${wine}:${guest}`);
            return { ok: true, wineId: wine, itemId: 'x', affinityGain: 1, affinityAfter: state.affinity + 1 };
        },
    });
    ctrl.select(0);
    const press = (afterMs: number) => { state.now += afterMs; return ctrl.banquet(); };
    return { state, ctrl, press };
}

export function createOathBanquetGuardSuite(): TestSuite {
    const suite = new TestSuite('結義堂擺酒防穿過與滿好感');

    suite.test('連點 10 下（每 150ms）不開酒；停手 900ms 再按才 1 次', async () => {
        const r = rig();
        for (let i = 0; i < 10; i++) assert.isFalse(await r.press(150));
        assert.equals(0, r.state.drinks.length);
        assert.isTrue(await r.press(900));
        assert.equals(1, r.state.drinks.length);
    });

    suite.test('換同伴、換酒、重開結義堂都要重新確認', async () => {
        const r = rig();
        await r.press(0);
        r.ctrl.select(0); r.ctrl.select(1);
        assert.isFalse(await r.press(900));
        r.ctrl.cycleWine();
        assert.isFalse(await r.press(900));
        r.ctrl.reset(); r.ctrl.select(1);
        assert.isFalse(await r.press(900));
        assert.equals(0, r.state.drinks.length);
    });

    suite.test('好感已滿：按幾下都不開酒', async () => {
        const r = rig(100);
        assert.isFalse(await r.press(0));
        assert.isFalse(await r.press(900));
        assert.equals(0, r.state.drinks.length);
        assert.equals('好感已滿，這瓶酒先留著', r.ctrl.lastNotice);
    });

    suite.test('規則端：好感 100 拒絕，99 仍可喝到 100', () => {
        const inventory = { ITEM_WINE_DUKANG: 3 };
        assert.equals('affinity-full', (holdBanquet(inventory, 'DUKANG_WINE', 'a', 'b', 100, false, OATH_CONFIG_DEFAULT) as { reason: string }).reason);
        const last = holdBanquet(inventory, 'DUKANG_WINE', 'a', 'b', 99, false, OATH_CONFIG_DEFAULT);
        assert.isTrue(last.ok && last.affinityGain === 1 && last.affinityAfter === 100);
    });

    return suite;
}
