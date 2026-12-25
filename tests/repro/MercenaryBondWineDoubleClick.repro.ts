/**
 * 【丙類：只有程式重入才會發生，現況會紅】SSR 傭兵用名酒結義，bondMercenaryToRoster 在扣酒的 await 之後才改傭兵狀態。
 * 同一 tick 呼叫兩次會扣兩份酒。玩家手指按不出來：TapGuard 擋 300ms，而本機扣酒只隔幾個 microtask（最後一例）。
 *
 * 真的：GameSession、createLocalApi 的 item.consume、PlayerSaveService。假的：武將模板、儲存後端。
 */
import { assert, TestSuite } from '../TestRunner';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';

/* eslint-disable @typescript-eslint/no-require-imports */

const WINE = 'ITEM_WINE_DUKANG';

async function rig() {
    const store = new PlayerSaveService(new MemoryStorageAdapter());
    const bundle = createLocalApi(store);
    const session = new GameSession(1);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(store);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    await session.addItem(WINE, 4, 'SHOP');
    session.setMercenaries({
        mercenaries: [{ uid: 'm1', daysLeft: 0, bond: 6, status: 'Trial', generalId: 'gen-merc', affection: 60 }],
        upkeep: [], cooldowns: [],
    });
    const template = { id: 'gen-merc', name: '測試', faction: 'shu', hp: 1000, rarityTier: 'epic' } as never;
    return { session, bond: () => session.bondMercenaryToRoster('m1', template), wine: () => session.itemCount(WINE) };
}

export function createMercenaryBondWineDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('重現：名酒結義重入');

    suite.test('對照組 按一次：扣杜康 2', async () => {
        const r = await rig();
        const result = await r.bond();
        console.log(`    按一次 ok=${result.ok} 扣酒=${4 - r.wine()}`);
        assert.equals(2, 4 - r.wine());
    });

    suite.test('同一 tick 呼叫兩次：扣杜康 4', async () => {
        const r = await rig();
        await Promise.all([r.bond(), r.bond()]);
        console.log(`    重入兩次 扣酒=${4 - r.wine()}`);
        assert.equals(2, 4 - r.wine());
    });

    suite.test('隔一個 setTimeout(0) 再呼叫（遠短於人手）：只扣 2', async () => {
        const r = await rig();
        const first = r.bond();
        await new Promise((resolve) => setTimeout(resolve, 0));
        await Promise.all([first, r.bond()]);
        console.log(`    隔一拍 扣酒=${4 - r.wine()}`);
        assert.equals(2, 4 - r.wine());
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createMercenaryBondWineDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
