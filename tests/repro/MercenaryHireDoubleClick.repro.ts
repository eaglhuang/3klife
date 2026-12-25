/**
 * 【現況重現，會紅】傭兵「試用招募」很快按兩下：吃掉 2 張試用券、多一名傭兵（沒有確認，乙類）。
 *
 * 真的：MercenaryPanelController、GameSession.hireTrialMercenary、PlayerSaveService。
 * 假的：武將模板、儲存後端（setTimeout 模擬 IndexedDB）；LobbyScene 的招募接線照抄。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { ITEM_TRIAL_TICKET } from '../../assets/scripts/core/systems/PlayerInventory';
import { MercenaryPanelController } from '../../assets/scripts/ui/core/MercenaryPanelController';

/* eslint-disable @typescript-eslint/no-require-imports */

class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 2));
        await super.set(key, value);
    }
}

function rig() {
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));
    const template = { id: 'gen-merc', name: '測試', faction: 'shu', hp: 1000, rarityTier: 'common' } as never;
    let seq = 0;
    const panel = new MercenaryPanelController({
        mercenaries: () => session.mercenaries.mercenaries,
        info: () => ({ originalOwnerName: '', generalName: '測試', rarity: 'R' }),
        bondPoints: () => session.bondPoints,
        bond: async () => false,
        trialTickets: () => session.itemCount(ITEM_TRIAL_TICKET),
        hire: async () => ((await session.hireTrialMercenary(`merc-${++seq}`, template)).ok ? '測試' : null),
    });
    return { session, panel, tickets: () => session.itemCount(ITEM_TRIAL_TICKET), mercs: () => session.mercenaries.mercenaries.length };
}

export function createMercenaryHireDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('重現：傭兵招募連按兩次');

    suite.test('對照組 按一次：扣 1 券、1 名傭兵', async () => {
        const r = rig();
        const before = r.tickets();
        await r.panel.hireTrial();
        console.log(`    按一次 扣券=${before - r.tickets()} 傭兵=${r.mercs()}`);
        assert.equals(1, before - r.tickets());
    });

    suite.test('第一次存檔中按第二下：又扣 1 券', async () => {
        const r = rig();
        const before = r.tickets();
        await Promise.all([r.panel.hireTrial(), r.panel.hireTrial()]);
        console.log(`    按兩次 扣券=${before - r.tickets()} 傭兵=${r.mercs()}`);
        assert.equals(1, before - r.tickets());
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createMercenaryHireDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
