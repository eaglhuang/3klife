/**
 * 【量測用，全綠＝記錄現況】結義堂的擺酒、結盟、割袍按鈕隔 0.35 秒連按兩次。
 * 真的：OathHallController、GameSession、createLocalApi 的 item.consume、PlayerSaveService、TapGuard（假時鐘）。
 * 假的：按鈕節點、儲存後端。接線照 LobbyScene._mountOathHall（按鈕沒有忙碌旗標、沒有確認窗）。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { FriendshipService } from '../../assets/scripts/core/services/FriendshipService';
import { OathHallController } from '../../assets/scripts/ui/core/OathHallController';

const WINE = 'ITEM_WINE_DUKANG';

async function rig(affinity: number) {
    FriendshipService.resetInstance();
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store);
    const session = new GameSession(1);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await session.addItem(WINE, 4, 'SHOP');
    FriendshipService.getInstance().addPair('a', 'b', affinity, 'test');
    const ctrl = new OathHallController({
        lead: () => 'a', nameOf: (id) => id, candidates: () => [{ id: 'b', name: 'b' }],
        affinity: (x, y) => session.pairAffinity(x, y), sworn: () => session.swornState(), config: () => session.oathConfig,
        itemCount: (id) => session.itemCount(id),
        formPact: (ids) => session.formSwornPact(ids), sever: (x, y) => session.severSwornTies(x, y),
        banquet: (w, h, g) => session.holdWineBanquet(w, h, g),
    });
    ctrl.select(0);
    return { session, ctrl, wine: () => session.itemCount(WINE) };
}

async function taps(times: number[], act: () => Promise<unknown>): Promise<number> {
    let now = 1_000_000;
    const guard = new TapGuard({ now: () => now });
    const node = { name: 'btnOathBanquet' };
    let accepted = 0;
    for (const at of times) {
        now = 1_000_000 + at;
        if (!guard.accept(node)) continue;
        accepted += 1;
        await act();
        await new Promise((r) => setTimeout(r, 0));
    }
    return accepted;
}

export function createOathHallDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：結義堂連按');
    for (const [affinity, times, cost] of [[0, [0], 1], [0, [0, 150], 1], [0, [0, 350], 2], [90, [0, 350], 2], [100, [0], 1]] as const) {
        suite.test(`擺酒（好感 ${affinity}）${times.join('/')}ms：扣杜康 ${cost}`, async () => {
            const r = await rig(affinity);
            const n = await taps([...times], () => r.ctrl.banquet());
            console.log(`    放行 ${n} 下，扣酒 ${4 - r.wine()}，好感 ${affinity}->${r.session.pairAffinity('a', 'b')}`);
            assert.equals(cost, 4 - r.wine());
        });
    }
    suite.test('結盟 0/350ms：只成立一份盟約', async () => {
        const r = await rig(80);
        await taps([0, 350], () => r.ctrl.formPact());
        console.log(`    盟約數 ${r.session.swornState().pacts.length}，第二下文案：${r.ctrl.lastNotice}`);
        assert.equals(1, r.session.swornState().pacts.length);
    });
    suite.test('割袍：按一下就生效（沒有確認）；0/350ms 第二下不重複', async () => {
        const r = await rig(80);
        await r.ctrl.formPact();
        r.ctrl.select(0);
        await taps([0], () => r.ctrl.sever());
        const once = r.session.swornState().severedPairs.length;
        const r2 = await rig(80);
        await r2.ctrl.formPact();
        r2.ctrl.select(0);
        await taps([0, 350], () => r2.ctrl.sever());
        console.log(`    按一下宿敵對數 ${once}、好感 ${r.session.pairAffinity('a', 'b')}；按兩下 ${r2.session.swornState().severedPairs.length}`);
        assert.equals(1, once);
        assert.equals(1, r2.session.swornState().severedPairs.length);
    });
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createOathHallDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
