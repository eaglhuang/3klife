/**
 * FallenCodex.test.ts — 戰死的名將也進英靈圖鑑（走 recordBattle 與圖鑑畫面讀的同一份歸檔）
 *
 * Unity 對照：EditMode 測試；打一場單挑被斬的戰鬥，再查圖鑑資料來源。
 */
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { spiritRelicsNewestFirst } from '../assets/scripts/ui/core/SpiritCodexController';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, extra: Record<string, unknown> = {}): GeneralConfig {
    return {
        id, name: id, faction: 'shu', gender: '男', age: 30, maxLifespan: 90, hp: 1000, vitality: 100, maxVitality: 100,
        str: 80, int: 60, lea: 70, pol: 50, cha: 60, luk: 40, ...extra,
    } as unknown as GeneralConfig;
}

function build(adapter: MemoryStorageAdapter, roster: GeneralConfig[]) {
    const session = new GameSession();
    const legacy = new LegacyService(adapter);
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setLifecycle(legacy);
    session.setRandomSource(() => 0.99);
    return { session, archiver: legacy.getArchiver() };
}

const slain = (id: string) => ({
    duelOutcomes: [{ winner: Faction.Enemy, loser: Faction.Player, winnerGeneralId: 'enemy', loserGeneralId: id, killed: true, fled: false, tutorial: false }],
});

export function createFallenCodexSuite(): TestSuite {
    const suite = new TestSuite('FallenCodex (戰死進英靈圖鑑)');

    suite.test('單挑被斬的名將當場進圖鑑；再打一場、換季都不重複', async () => {
        const w = build(new MemoryStorageAdapter(), [general('hero', { isHistorical: true }), general('mate')]);
        w.session.startNewGame(1);
        await w.session.recordBattle(['hero'], 'enemy-win', slain('hero'));
        const first = await w.archiver.getSpiritCard('hero');
        assert.equals('battle', first?.deathContext.cause ?? '');
        assert.equals('hero', spiritRelicsNewestFirst(await w.archiver.getAllSpiritCards()).map((c) => c.uid).join(','));
        await w.session.recordBattle(['hero'], 'enemy-win', slain('hero'));
        await w.session.advanceSeason();
        const all = await w.archiver.getAllSpiritCards();
        assert.equals(1, all.length);
        assert.equals(first!.archivedAt, all[0].archivedAt);
    });

    suite.test('舊存檔裡早已陣亡的武將不補造', async () => {
        const w = build(new MemoryStorageAdapter(), [general('old', { isHistorical: true, status: 'dead' }), general('mate')]);
        w.session.startNewGame(1);
        await w.session.recordBattle(['mate'], 'player-win', {});
        await w.session.advanceSeason();
        assert.equals(0, (await w.archiver.getAllSpiritCards()).length);
    });

    return suite;
}
