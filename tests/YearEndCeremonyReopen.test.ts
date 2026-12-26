/**
 * YearEndCeremonyReopen.test.ts — 典禮還沒收下賞賜就重載：補得回來、收下後不再開
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

export function createYearEndCeremonyReopenSuite(): TestSuite {
    const suite = new TestSuite('YearEndCeremonyReopen (典禮補開)');

    const make = (adapter: MemoryStorageAdapter): GameSession => {
        const session = new GameSession(5);
        session.setRosterStore(new InMemoryRosterStore());
        session.setSaveService(new PlayerSaveService(adapter));
        session.setAutoSave(false);
        return session;
    };

    suite.test('換年後重載仍待播；記下分數（收下賞賜）後不再待播', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = make(adapter);
        assert.equals(0, session.unclaimedCeremonyYear);
        for (let i = 0; i < 4; i++) await session.advanceSeason();
        assert.equals(1, session.unclaimedCeremonyYear);
        await session.save();
        const loaded = make(adapter);
        await loaded.load();
        assert.equals(1, loaded.unclaimedCeremonyYear);
        await loaded.recordYearEndCeremonyScore(1, 100);
        assert.equals(0, loaded.unclaimedCeremonyYear);
        await loaded.save();
        const again = make(adapter);
        await again.load();
        assert.equals(0, again.unclaimedCeremonyYear);
    });

    suite.test('分數只在收下賞賜成功後記；大廳載入完成時補開', () => {
        const panels = fs.readFileSync('assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts', 'utf8');
        const claim = panels.indexOf('export async function claimYearEndCeremonyReward');
        assert.equals(1, panels.split('recordYearEndCeremonyScore(').length - 1);
        assert.isTrue(panels.indexOf('recordYearEndCeremonyScore(') > panels.indexOf('if (!outcome.ok)', claim));
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes('this._restoreUnclaimedCeremony();'));
    });

    return suite;
}
