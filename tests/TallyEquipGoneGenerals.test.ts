/** TallyEquipGoneGenerals — 虎符不可裝給已退役、已故、被俘的武將；卸下不受限 */
import { TestSuite, assert } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';

const GONE: ReadonlyArray<[string, Record<string, unknown>, string]> = [
    ['dead', { status: 'dead' }, 'sortie.block.dead'],
    ['captive', { captivity: { nationId: 'wei', sinceSeason: 0 } }, 'sortie.block.captive'],
    ['retired', { isMentorCard: true }, 'sortie.block.retiredMentor'],
];

async function createSession(): Promise<GameSession> {
    const roster = GONE.map(([id, extra]) => ({ id, name: id, status: 'alive', ...extra }) as unknown as GeneralConfig);
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore(roster));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    await session.registerTallyCards([{ uid: 't1', templateId: 'tpl', sourceGeneralUid: 'src', quality: 'R', score: 0, source: 'death', producedSeason: 1 } as TigerTallyCard]);
    return session;
}

export function createTallyEquipGoneGeneralsSuite(): TestSuite {
    const suite = new TestSuite('TallyEquipGoneGenerals (虎符不可裝給已離隊者)');

    suite.test('equipTally 回理由鍵，虎符留在倉庫', async () => {
        const session = await createSession();
        for (const [id, , key] of GONE) {
            const result = await session.equipTally('t1', id);
            assert.equals(key, result && !result.ok ? String(result.reason) : 'equipped', id);
            assert.equals(null, session.tallyHoldings.t1, id);
        }
    });

    suite.test('commitTallyChange（裝備分頁）同樣擋下，忠誠不動', async () => {
        const session = await createSession();
        for (const [id] of GONE) {
            const result = await session.commitTallyChange(id, 't1');
            assert.isFalse(result.ok, id);
            assert.equals(null, session.tallyHoldings.t1, id);
            assert.isTrue(session.tallyLoyalty[id] === undefined, id);
        }
    });

    return suite;
}
