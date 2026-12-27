/**
 * SilverSaveOrder.test.ts — 銀兩異動不可比效果早一步寫檔：任何一筆寫檔都當「就在這裡被關掉」來讀。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { itemCount, ITEM_TRIAL_TICKET } from '../assets/scripts/core/systems/PlayerInventory';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function rig() {
    const written: string[] = [];
    const service = new PlayerSaveService(new MemoryStorageAdapter());
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(service);
    session.setAutoSave(false);
    session.configureFamily(JSON.parse(fs.readFileSync('assets/resources/data/family-config.json', 'utf8')));
    session.silverLedger.creditSilver(1000);
    const point = () => `銀${session.silverLedger.silverBalance()} 券${itemCount(session.inventory, ITEM_TRIAL_TICKET)}`;
    const original = service.save.bind(service);
    service.save = async (snapshot, rev) => { written.push(point()); await original(snapshot, rev); };
    session.setAutoSave(true);
    await session.save();
    written.length = 0;
    return { session, written, point, effect: () => session.addItem(ITEM_TRIAL_TICKET, 1, 'SHOP') };
}

export function createSilverSaveOrderSuite(): TestSuite {
    const suite = new TestSuite('SilverSaveOrder 銀兩與效果同一筆');

    for (const [name, move] of [['扣銀', (s: GameSession) => s.silverLedger.spendSilver(100)], ['入銀', (s: GameSession) => s.silverLedger.creditSilver(100)]] as const) {
        suite.test(`${name}後同一動作內給效果：沒有半套的存檔`, async () => {
            const t = await rig();
            move(t.session);
            void t.effect();
            await tick();
            assert.isTrue(t.written.length > 0);
            assert.isTrue(t.written.every((w) => w === t.point()), t.written.join('|'));
        });
    }

    suite.test('排隊的存檔在下一個事件（切背景、關頁）之前就寫出去', async () => {
        const t = await rig();
        let seenByNextEvent = -1;
        setTimeout(() => { seenByNextEvent = t.written.length; }, 0);
        t.session.silverLedger.spendSilver(100);
        await tick();
        assert.equals(1, seenByNextEvent);
    });

    suite.test('換季壓住存檔時照舊不寫，放行才寫一次', async () => {
        const t = await rig();
        const release = t.session.holdSeasonSaves();
        t.session.silverLedger.spendSilver(100);
        await tick();
        assert.equals(0, t.written.length);
        await release();
        assert.equals(1, t.written.length);
        assert.equals(t.point(), t.written[0]);
    });

    return suite;
}
