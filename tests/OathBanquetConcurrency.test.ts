/**
 * OathBanquetConcurrency.test.ts — 名酒宴飲並行呼叫兩次只扣一瓶、好感只加一次
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function wiredSession(session: GameSession, store: PlayerSaveService): void {
    const bundle = createLocalApi(store, { now: () => 1_000 });
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
}

function general(id: string): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40,
    } as unknown as GeneralConfig;
}

async function sessionWith(ids: string[]): Promise<GameSession> {
    FriendshipService.resetInstance();
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore(ids.map(general)));
    wiredSession(session, new PlayerSaveService(new MemoryStorageAdapter()));
    await session.setLeadGeneral(ids[0]);
    return session;
}

export function createOathBanquetConcurrencySuite(): TestSuite {
    const suite = new TestSuite('名酒宴飲並行');

    suite.test('同一對連續呼叫兩次（不等前一次）：只扣 1 瓶、好感只加一次', async () => {
        const s = await sessionWith(['lead', 'b']);
        await s.addItem('ITEM_WINE_GREEN_PLUM', 2);
        const [first, second] = await Promise.all([s.holdWineBanquet('GREEN_PLUM', 'lead', 'b'), s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')]);
        assert.isTrue(first.ok);
        assert.equals('busy', (second as { reason?: string }).reason);
        assert.equals(1, s.itemCount('ITEM_WINE_GREEN_PLUM'));
        assert.equals(25, s.pairAffinity('lead', 'b'));
    });

    suite.test('前一次做完後可以再喝第二瓶', async () => {
        const s = await sessionWith(['lead', 'b']);
        await s.addItem('ITEM_WINE_GREEN_PLUM', 2);
        assert.isTrue((await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')).ok);
        assert.isTrue((await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')).ok);
        assert.equals(0, s.itemCount('ITEM_WINE_GREEN_PLUM'));
        assert.equals(50, s.pairAffinity('lead', 'b'));
    });

    suite.test('扣酒丟例外後旗標放掉', async () => {
        const s = await sessionWith(['lead', 'b']);
        await s.addItem('ITEM_WINE_GREEN_PLUM', 1);
        const inner = s as unknown as { _consumeViaItemApi: (...a: unknown[]) => Promise<boolean> };
        const real = inner._consumeViaItemApi;
        inner._consumeViaItemApi = async () => { throw new Error('boom'); };
        await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b').catch(() => undefined);
        inner._consumeViaItemApi = real;
        assert.isTrue((await s.holdWineBanquet('GREEN_PLUM', 'lead', 'b')).ok);
    });

    return suite;
}
