// @spec-source → 生活經濟循環（食物換糧）；PROG-2-11945
/** GrainExchange.test.ts — grain.exchange.query／grain.exchange：食物成品兌換糧草（宿主與物品庫用假物件） */
import { assert, TestSuite } from './TestRunner';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerGrainCommands, type GrainHost } from '../assets/scripts/core/api/localserver/GrainCommands';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { API_COMMANDS, type GrainExchangeQueryResult, type GrainExchangeResult } from '../assets/scripts/shared/api/ApiCommands';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';

const GOOD = 'good_cooking_brew';
const ITEM = productItemIdOf(GOOD, DEFAULT_PRODUCT_STOCK_CONFIG);
const RATE = DEFAULT_LIFE_GOODS.get(GOOD)!.grainValue;

class Host implements GrainHost {
    public constructor(public food: number, public readonly cap: number) {}
    public creditMilitaryFood(amount: number): { applied: number; value: number } {
        const before = this.food;
        this.food = Math.max(0, Math.min(this.cap, before + Math.trunc(amount)));
        return { applied: this.food - before, value: this.food };
    }
    public foodState(): { food: number; cap: number } { return { food: this.food, cap: this.cap }; }
    public foodFallbackRate(): number { return 1; }
}

function server(host: GrainHost | null, stock: Record<string, number>): LocalApiAdapter {
    const s = new LocalApiAdapter({ now: () => 1_000 });
    s.register('item.count', (args) => ({ result: { itemId: args.itemId, count: stock[args.itemId as string] ?? 0 } }));
    s.register('item.consume', (args) => {
        const id = args.itemId as string;
        stock[id] = (stock[id] ?? 0) - (args.qty as number);
        return { result: { itemId: id, count: stock[id] }, delta: [{ path: `/inventory/${id}`, op: 'replace', value: stock[id] }] };
    });
    registerGrainCommands(s, () => host);
    return s;
}

export function createGrainExchangeSuite(): TestSuite {
    const suite = new TestSuite('GrainExchange (grain.exchange PROG-2-11945)');
    suite.test('兩個命令已登錄：query 為查詢、exchange 為命令', () => {
        assert.equals('query', API_COMMANDS['grain.exchange.query'].kind);
        assert.equals('cmd', API_COMMANDS['grain.exchange'].kind);
    });
    suite.test('query 只列持有量大於 0 的食物成品，帶匯率與府庫現況', async () => {
        const res = await server(new Host(100, 1000), { [ITEM]: 5 }).query<GrainExchangeQueryResult>('grain.exchange.query', {});
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(1, res.result.lines.length);
        assert.equals(RATE, res.result.lines[0].rate);
        assert.equals(5, res.result.lines[0].count);
        assert.equals(1000, res.result.cap);
    });
    suite.test('exchange：扣成品、入糧草＝件數×匯率', async () => {
        const host = new Host(100, 1000);
        const stock = { [ITEM]: 5 };
        const res = await server(host, stock).cmd<GrainExchangeResult>('grain.exchange', { goodId: GOOD, count: 3 });
        assert.isTrue(!isApiFail(res));
        if (isApiFail(res)) return;
        assert.equals(3 * RATE, res.result.grainGained);
        assert.equals(100 + 3 * RATE, host.food);
        assert.equals(2, stock[ITEM]);
    });
    suite.test('持有不足：回失敗且糧草不動', async () => {
        const host = new Host(100, 1000);
        const stock = { [ITEM]: 1 };
        const s = server(host, stock);
        s.register('item.consume', () => { throw new Error('不足'); });
        let failed = false;
        try { const r = await s.cmd('grain.exchange', { goodId: GOOD, count: 3 }); failed = isApiFail(r); } catch { failed = true; }
        assert.isTrue(failed);
        assert.equals(100, host.food);
    });
    suite.test('糧倉放不下、數量非法、非食物品目都拒絕且不動', async () => {
        const host = new Host(990, 1000);
        const stock = { [ITEM]: 50 };
        const s = server(host, stock);
        for (const args of [{ goodId: GOOD, count: 50 }, { goodId: GOOD, count: 0 }, { goodId: GOOD, count: 1.5 }, { goodId: 'good_smithing', count: 1 }, { goodId: 'nope', count: 1 }]) {
            const r = await s.cmd('grain.exchange', args);
            assert.isTrue(isApiFail(r));
        }
        assert.equals(990, host.food);
        assert.equals(50, stock[ITEM]);
    });
    suite.test('宿主未綁定：回失敗', async () => {
        const r = await server(null, {}).cmd('grain.exchange', { goodId: GOOD, count: 1 });
        assert.isTrue(isApiFail(r));
    });
    return suite;
}
