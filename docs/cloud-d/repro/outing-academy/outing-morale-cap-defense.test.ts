import { prodWiring } from '../prod-wiring';
import { TestSuite, assert } from '../../../../tests/TestRunner';
import { GameSession, InMemoryRosterStore } from '../../../../assets/scripts/core/managers/GameSession';
import { services } from '../../../../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';

function newSession(adapter: MemoryStorageAdapter): GameSession {
    services().initialize();
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(prodWiring(new PlayerSaveService(adapter)).gateway);
    s.startNewGame(7);
    return s;
}
export function createOutingMoraleCapDefenseSuite(): TestSuite {
    const suite = new TestSuite('OutingMoraleCapDefense (每季 ±10 上限不因守城戰敗或重開歸零)');
    suite.test('對照：同季 +5、+5 後第三次為 0', async () => {
        const s = newSession(new MemoryStorageAdapter());
        assert.equals(5, await s.commitOutingMorale(5, 0));
        assert.equals(5, await s.commitOutingMorale(5, 0));
        assert.equals(0, await s.commitOutingMorale(5, 0));
    });
    suite.test('同季守城戰敗後，出巡仍不能再加', async () => {
        const s = newSession(new MemoryStorageAdapter());
        await s.commitOutingMorale(5, 0); await s.commitOutingMorale(5, 0);
        await s.recordBattle(['lead-1'], 'enemy-win', { defense: { moraleOnVictory: 2, playerGeneralsDown: false } });
        assert.equals(0, await s.commitOutingMorale(5, 0), '本季已加滿 10，守城敗後不該再加');
    });
    suite.test('同季已扣 10，存檔重開後不能再扣', async () => {
        const ad = new MemoryStorageAdapter();
        const s = newSession(ad);
        assert.equals(-5, await s.commitOutingMorale(-5, 0)); assert.equals(-5, await s.commitOutingMorale(-5, 0));
        assert.equals(0, await s.commitOutingMorale(-5, 0));
        await s.save();
        const r = new GameSession();
        r.setRosterStore(new InMemoryRosterStore([]));
        r.setSaveService(prodWiring(new PlayerSaveService(ad)).gateway);
        assert.isTrue(await r.load());
        assert.equals(0, await r.commitOutingMorale(-5, 0), '重開後同季又被扣');
    });
    return suite;
}
