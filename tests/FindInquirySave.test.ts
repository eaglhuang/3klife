import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

export function createFindInquirySaveSuite(): TestSuite {
    const suite = new TestSuite('FindInquirySave');
    const make = (adapter: MemoryStorageAdapter): GameSession => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(adapter));
        return session;
    };

    suite.test('打聽到的人存檔讀得回來；沒打聽過的舊檔照樣開', async () => {
        services().initialize();
        const adapter = new MemoryStorageAdapter();
        const session = make(adapter);
        session.startNewGame(7);
        await session.save();
        const old = make(adapter);
        assert.isTrue(await old.load());
        assert.equals(0, old.findInquiredIds().length);
        await session.recordFindInquiry('zhao_yun');
        await session.save();
        const restored = make(adapter);
        assert.isTrue(await restored.load());
        assert.equals('zhao_yun', restored.findInquiredIds().join(','));
    });
    return suite;
}
