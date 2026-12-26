/**
 * OathBanquetGuard.test.ts — 結義堂擺酒：好感已滿不扣酒；要停手滿 800ms 再按才開酒
 */
import { assert, TestSuite } from './TestRunner';
import { OathHallController } from '../assets/scripts/ui/core/OathHallController';
import { holdBanquet } from '../assets/scripts/core/systems/WineBanquet';
import { DEFAULT_OATH_CONFIG as OATH_CONFIG_DEFAULT } from '../assets/scripts/core/systems/OathConfig';

function rig(affinity = 0, sworn = false) {
    const state = { now: 1000, affinity, drinks: [] as string[], wine: 5, cuts: [] as string[] };
    const ctrl = new OathHallController({
        now: () => state.now,
        lead: () => 'a', nameOf: (id) => id, candidates: () => [{ id: 'b', name: 'b' }, { id: 'c', name: 'c' }],
        affinity: () => state.affinity, sworn: () => ({ pacts: sworn ? [{ pactId: 'P', swornBrotherIds: ['a', 'b'], isPactActive: true, createdSeason: 1 }] : [], severedPairs: [] }), config: () => OATH_CONFIG_DEFAULT,
        itemCount: () => state.wine,
        formPact: async () => ({ ok: false, reason: 'member-count' }) as never,
        sever: async (_offender, victim) => {
            if (!sworn) return { ok: false, reason: 'not-sworn' } as never;
            state.cuts.push(victim);
            return { ok: true, lockedAffinity: -100 } as never;
        },
        isAdult: () => true,
        banquet: async (wine, _host, guest) => {
            state.drinks.push(`${wine}:${guest}`);
            return { ok: true, wineId: wine, itemId: 'x', affinityGain: 1, affinityAfter: state.affinity + 1 };
        },
    });
    ctrl.select(0);
    const press = (afterMs: number) => { state.now += afterMs; return ctrl.banquet(); };
    const cut = (afterMs: number) => { state.now += afterMs; return ctrl.sever(); };
    return { state, ctrl, press, cut };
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

    suite.test('割袍：連點 10 下不斷義；停手 900ms 再按才 1 次', async () => {
        const r = rig(70, true);
        for (let i = 0; i < 10; i++) assert.isFalse(await r.cut(150));
        assert.equals(0, r.state.cuts.length);
        assert.equals('斷了就無法挽回，再按一次與 b 割袍', r.ctrl.lastNotice);
        assert.isTrue(await r.cut(900));
        assert.equals('b', r.state.cuts.join());
    });

    suite.test('割袍：取消選取再選回來要重新確認；不在同一盟約直接回原因', async () => {
        const r = rig(70, true);
        await r.cut(0);
        r.ctrl.select(0); r.ctrl.select(0);
        assert.isFalse(await r.cut(900));
        assert.equals(0, r.state.cuts.length);
        const stranger = rig(70);
        assert.isFalse(await stranger.cut(0));
        assert.equals('雙方不在同一盟約，無從割袍斷義', stranger.ctrl.lastNotice);
    });

    suite.test('按過割袍／擺酒後改按桃園結義，之後按一下不會直接成立', async () => {
        const cut = rig(70, true);
        await cut.cut(0);
        await cut.ctrl.formPact();
        assert.isFalse(await cut.cut(900));
        assert.equals(0, cut.state.cuts.length);
        const drink = rig();
        await drink.press(0);
        await drink.ctrl.formPact();
        assert.isFalse(await drink.press(900));
        assert.equals(0, drink.state.drinks.length);
    });

    suite.test('扣酒還沒做完時，再確認一輪也不會扣第二瓶', async () => {
        const r = rig();
        let release = (): void => undefined;
        const gate = new Promise<void>((done) => { release = done; });
        const original = (r.ctrl as unknown as { deps: { banquet: (...a: unknown[]) => Promise<unknown> } }).deps;
        const inner = original.banquet;
        original.banquet = async (...a) => { const out = await inner(...a); await gate; return out; };
        await r.press(0);
        const first = r.press(900);
        const second = r.press(900);
        const third = r.press(900);
        release();
        await Promise.all([first, second, third]);
        assert.equals(1, r.state.drinks.length);
    });

    suite.test('規則端：好感 100 拒絕，99 仍可喝到 100', () => {
        const inventory = { ITEM_WINE_DUKANG: 3 };
        assert.equals('affinity-full', (holdBanquet(inventory, 'DUKANG_WINE', 'a', 'b', 100, false, OATH_CONFIG_DEFAULT) as { reason: string }).reason);
        const last = holdBanquet(inventory, 'DUKANG_WINE', 'a', 'b', 99, false, OATH_CONFIG_DEFAULT);
        assert.isTrue(last.ok && last.affinityGain === 1 && last.affinityAfter === 100);
    });

    return suite;
}
