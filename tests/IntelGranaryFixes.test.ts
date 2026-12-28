/**
 * IntelGranaryFixes.test.ts — 情報糧倉 v66 Duet2 審查七條問題的回歸測試。
 *
 * 1. 打聽記憶存讀後保留，不重付。
 */
import { assert, TestSuite } from './TestRunner';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { normalizeWorldStageSave } from '../assets/scripts/core/systems/WorldStageDirector';
import { purchaseIntel, type IntelShopPort } from '../assets/scripts/ui/coreux/IntelPurchaseModel';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';

const nations = createRivalWorld().nations;
const names = Object.fromEntries(nations.map((n) => [n.id, n.id]));

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

/** 以 session 的打聽記憶為帳本的打聽埠，回傳已扣的銀兩清單 */
function shopOn(session: GameSession, season: number, paid: number[]): IntelShopPort {
    return {
        tr: (_key, zhTW) => zhTW,
        bought: session.intelMemo,
        silver: async () => 1000,
        pay: async (amount) => { paid.push(amount); return true; },
        save: () => normalizeWorldStageSave(undefined),
        nextSeason: () => season,
        locale: () => 'zh-TW',
    };
}

export function createIntelGranaryFixesSuite(): TestSuite {
    const suite = new TestSuite('IntelGranaryFixes（情報糧倉 Duet2 七條）');

    suite.test('第1條：打聽後存檔再讀回，同季同國再看不重付', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        const paidBefore: number[] = [];
        const bought = await purchaseIntel(shopOn(first, 5, paidBefore), nations, names, 'wu', 'rumor');
        assert.isTrue(bought.ok);
        assert.equals(1, paidBefore.length);
        await first.save();

        const second = makeSession(adapter);
        assert.isTrue(await second.load());
        assert.isTrue(second.intelMemo.has('5|wu'), 'memo-missing');

        const paidAfter: number[] = [];
        const again = await purchaseIntel(shopOn(second, 5, paidAfter), nations, names, 'wu', 'rumor');
        assert.isTrue(again.ok);
        assert.equals(0, paidAfter.length);
    });

    suite.test('第1條：讀回後同季換一國仍要付（記憶只擋同季同國）', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        await purchaseIntel(shopOn(first, 5, []), nations, names, 'wu', 'rumor');
        await first.save();

        const second = makeSession(adapter);
        assert.isTrue(await second.load());
        const other = nations.find((n) => n.id !== 'wu');
        assert.isTrue(other !== undefined, 'need-other-nation');
        const paid: number[] = [];
        const r = await purchaseIntel(shopOn(second, 5, paid), nations, names, other!.id, 'rumor');
        assert.isTrue(r.ok);
        assert.equals(1, paid.length);
    });

    suite.test('第2條：開新局糧倉本季額度歸零', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.startNewGame(1);
        // 模擬上一局本季已買滿、賣滿
        (session as unknown as { _granaryQuota: { season: number; bought: number; sold: number } })._granaryQuota = { season: 0, bought: 120, sold: 120 };
        session.startNewGame(2);
        assert.equals(120, session.granaryQuotaLeft('bought'), 'bought-not-reset');
        assert.equals(120, session.granaryQuotaLeft('sold'), 'sold-not-reset');
    });

    return suite;
}
