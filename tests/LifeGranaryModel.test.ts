import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerGrainCommands } from '../assets/scripts/core/api/localserver/GrainCommands';
import { foodGrainRateFor } from '../assets/scripts/core/economy/FoodGrainRecord';
import {
    exchangeGranaryFood, granaryMaxCount, LIFE_GRANARY_ENABLED, loadGranaryRows, type GranaryApiPort,
} from '../assets/scripts/ui/life/LifeGranaryModel';

/** 背包用假的，糧草走真的 grain.grant 處理器 */
function world(stock: Record<string, number>, food: number, cap: number, grantFails = false) {
    const state = { food };
    const server = new LocalApiAdapter({ now: () => 1_000 });
    registerGrainCommands(server, () => grantFails ? null : {
        creditMilitaryFood: (amount) => { state.food = Math.min(cap, state.food + amount); return { applied: amount, value: state.food }; },
    });
    const api: GranaryApiPort = {
        cmd: async <T>(name: string, args: unknown) => {
            const a = args as { itemId: string; qty: number };
            if (name === 'item.count') return { ok: true, result: { count: stock[a.itemId] ?? 0 } as unknown as T };
            if (name === 'item.consume') { stock[a.itemId] -= a.qty; return { ok: true }; }
            if (name === 'item.grant') { stock[a.itemId] += a.qty; return { ok: true }; }
            const res = await server.cmd<T>(name as 'grain.grant', args as Record<string, unknown>);
            return { ok: res.ok };
        },
    };
    const host = { left: 120, granaryGrainLeft: () => host.left, addGranaryGrain: (d: number) => { host.left -= d; } };
    return { api, state, stock, host, store: () => ({ food: state.food, cap, season: 1, seasonLeft: host.left }) };
}

const FISH = 'ITEM_GOOD_FISHING';

export function createLifeGranaryModelSuite(): TestSuite {
    const suite = new TestSuite('LifeGranaryModel (PROG-2-11945)');

    suite.test('開關預設開', () => { assert.isTrue(LIFE_GRANARY_ENABLED); });

    suite.test('最多可換受持有量與剩餘空間限制', () => {
        assert.equals(5, granaryMaxCount(5, 10, 0, 1000));
        assert.equals(2, granaryMaxCount(5, 10, 980, 1000));
        assert.equals(0, granaryMaxCount(5, 10, 1000, 1000));
    });

    suite.test('只列持有的食物成品，匯率與季末換糧相同', async () => {
        const w = world({ [FISH]: 3, ITEM_GOOD_SMITHING: 4 }, 0, 1000);
        const rows = await loadGranaryRows(w.api, w.store());
        assert.equals(FISH, rows.map((r) => r.itemId).join());
        assert.equals(foodGrainRateFor('good_fishing', 1), rows[0].rate);
        assert.isTrue(rows[0].listSilver > 0, '上架單價要顯示');
    });

    suite.test('兌換：扣成品、經 grain.grant 入府庫；放不下整筆不做', async () => {
        const w = world({ [FISH]: 3 }, 0, 25);
        const out = await exchangeGranaryFood(w.api, w.store(), { itemId: FISH, rate: 10 }, 2, w.host);
        assert.isTrue(out.ok);
        assert.equals(20, w.state.food);
        assert.equals(1, w.stock[FISH]);
        const full = await exchangeGranaryFood(w.api, w.store(), { itemId: FISH, rate: 10 }, 1, w.host);
        assert.isFalse(full.ok);
        assert.equals(1, w.stock[FISH]);
    });

    suite.test('入糧失敗：成品退回', async () => {
        const w = world({ [FISH]: 3 }, 0, 1000, true);
        const out = await exchangeGranaryFood(w.api, w.store(), { itemId: FISH, rate: 10 }, 2, w.host);
        assert.isFalse(out.ok);
        assert.equals(3, w.stock[FISH]);
        assert.equals(120, w.host.left);
    });

    return suite;
}
