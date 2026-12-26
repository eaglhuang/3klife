/** 退隱轉教官卡的武將不可再當內政主事（雲端抓蟲 D5） */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const general = (id: string, extra: Record<string, unknown> = {}): GeneralConfig => ({ id, name: id, faction: 'shu', gender: '男', age: 30, hp: 100,
    str: 50, int: 50, lea: 50, pol: 50, cha: 50, luk: 40, role: 'Combat', ...extra }) as unknown as GeneralConfig;

export function createRetiredNotGovernorSuite(): TestSuite {
    const suite = new TestSuite('RetiredNotGovernor（退隱者不當主事）');
    suite.test('自動治理不派、手動也派不了', async () => {
        const s = new GameSession();
        s.setRosterStore(new InMemoryRosterStore([]));
        s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
        s.startNewGame(9);
        await s.addGenerals([general('old', { age: 62, pol: 99, int: 99 }), general('young')]);
        await s.retireGeneral('old');
        assert.isFalse(s.assignGovernor('commerce', 'old').ok, '手動');
        s.setAutoGovernance(true);
        assert.isFalse(s.governanceAssignments.some((a) => a.generalUid === 'old'), '自動');
        assert.isTrue(s.governanceAssignments.some((a) => a.generalUid === 'young'), '其他人照派');
    });
    return suite;
}
