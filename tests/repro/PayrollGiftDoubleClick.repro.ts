/**
 * 【量測用，全綠＝記錄現況】欠薪送禮：按鈕路徑（runExclusive）與程式重入（丙類）。
 * 真的：GameSession.giftPayrollRelief、createLocalApi 的 item.consume、TapGuard。假的：欠薪名單、儲存後端、節點。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { DEFAULT_LIFE_GOODS, productItemIdOf } from '../../assets/scripts/core/economy/LifeProductStock';

async function rig() {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store);
    const session = new GameSession(1);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    Object.defineProperty(session, 'payrollPayees', { get: () => [{ id: 'g1', name: '甲', arrears: 1, loyalty: 50 }] });
    const good = Array.from(DEFAULT_LIFE_GOODS.values())[0];
    const item = productItemIdOf(good.id);
    await session.addItem(item, 4, 'DROP');
    return { session, give: () => session.giftPayrollRelief('g1', good.id), used: () => 4 - session.itemCount(item) };
}

export function createPayrollGiftDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：欠薪送禮連按');
    for (const times of [[0], [0, 350]]) {
        suite.test(`同一列 ${times.join('/')}ms（runExclusive）：扣 1`, async () => {
            const r = await rig();
            let now = 1_000_000;
            const guard = new TapGuard({ now: () => now });
            for (const at of times) {
                now = 1_000_000 + at;
                if (guard.accept({ name: 'Row' })) await guard.runExclusive(r.give);
            }
            console.log(`    扣成品 ${r.used()}`);
            assert.equals(1, r.used());
        });
    }
    suite.test('丙類：同一 tick 直接呼叫兩次（繞過按鈕）扣 2', async () => {
        const r = await rig();
        const out = await Promise.all([r.give(), r.give()]);
        console.log(`    ok=${out.map((x) => x.ok).join(',')} 扣成品 ${r.used()}`);
        assert.equals(2, r.used());
    });
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createPayrollGiftDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
