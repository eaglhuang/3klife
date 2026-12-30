/**
 * AcademyOutingBondApply — 學府外出相遇好感寫入套用到結緣好感（PROG-2-11561）
 *
 * 紅燈規格：學府存檔寫入時，快照的 outingBondFavorWrites 交給 giftToFemale 套到
 * FemaleSystemState.giftAffection，套用後從快照清空；重寫（重入）或重複載入不重複加分。
 *
 * Unity 對照：EditMode Test，驗證「事件佇列被消費一次」。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GameAcademySaveStore, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const CHILD = { id: 'child-a', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig;

function snapshot(overrides: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return {
        schemaVersion: 1, childId: 'child-a', clanUuid: 'clan-x', academyId: 'academy-x', prngSeedHex: 'abcd',
        currentTurn: 5, energy: 10, stepIndex: 0,
        stats: { str: 10, lea: 10, int: 10, pol: 10, cha: 10 },
        learnedTactics: [], learnedTraits: [], chronicles: [], interruptOptions: [], graduated: false,
        gimmickStatePayload: {},
        outingBondFavorWrites: [{ generalId: 'gen-b', giftValue: 12 }],
        outingBondWriteKeys: ['1|child-a|gen-b|5'],
        ...overrides,
    } as unknown as AcademyStateSnapshot;
}

function makeSession(adapter: MemoryStorageAdapter): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([{ ...CHILD }]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setRandomSource(() => 0.4);
    return session;
}

function recordOf(committed: AcademyStateSnapshot): Omit<PersistedAcademyRecord, 'frozenGameTime'> {
    return { committed, before: null, action: null, acknowledged: true } as unknown as Omit<PersistedAcademyRecord, 'frozenGameTime'>;
}

export function createAcademyOutingBondApplySuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingBondApply (外出相遇好感套用 PROG-2-11561)');

    suite.test('學府存檔寫入時好感寫入套到結緣好感，並清空快照', () => {
        const session = makeSession(new MemoryStorageAdapter());
        new GameAcademySaveStore(session).write(recordOf(snapshot()));
        assert.equals(12, session.femaleSystemState.giftAffection['gen-b'] ?? 0, '好感 +12');
        assert.equals(0, session.academyRecord!.committed.outingBondFavorWrites!.length, '套用後清空');
        assert.equals(1, session.academyRecord!.committed.outingBondWriteKeys!.length, '冪等鍵保留');
    });

    suite.test('重入：同一批寫入再寫一次不重複加分', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        store.write(recordOf(snapshot()));
        store.write(recordOf(snapshot()));
        assert.equals(12, session.femaleSystemState.giftAffection['gen-b'] ?? 0, '不重複加');
    });

    suite.test('重複載入：讀檔後再寫入不重複加分', async () => {
        const adapter = new MemoryStorageAdapter();
        const first = makeSession(adapter);
        new GameAcademySaveStore(first).write(recordOf(snapshot()));
        assert.isTrue(await first.save() !== null);

        const second = makeSession(new MemoryStorageAdapter());
        second.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await second.load());
        assert.equals(12, second.femaleSystemState.giftAffection['gen-b'] ?? 0, '讀檔後好感保留');
        new GameAcademySaveStore(second).write(recordOf(snapshot()));
        assert.equals(12, second.femaleSystemState.giftAffection['gen-b'] ?? 0, '讀檔後重寫舊快照不重複加');
    });

    suite.test('新遊戲後同鍵的外出好感仍會套用（冪等鍵隨新遊戲清空）', () => {
        const session = makeSession(new MemoryStorageAdapter());
        const store = new GameAcademySaveStore(session);
        store.write(recordOf(snapshot()));
        session.startNewGame(7);
        const before = session.femaleSystemState.giftAffection['gen-b'] ?? 0;
        store.write(recordOf(snapshot()));
        assert.equals(before + 12, session.femaleSystemState.giftAffection['gen-b'] ?? 0, '新遊戲同鍵要加');
    });

    suite.test('換存檔後同鍵的外出好感仍會套用（讀檔依存檔紀錄重建冪等鍵）', async () => {
        const session = makeSession(new MemoryStorageAdapter());
        new GameAcademySaveStore(session).write(recordOf(snapshot()));
        const emptyAdapter = new MemoryStorageAdapter();
        await makeSession(emptyAdapter).save();
        session.setSaveService(new PlayerSaveService(emptyAdapter));
        assert.isTrue(await session.load());
        const before = session.femaleSystemState.giftAffection['gen-b'] ?? 0;
        new GameAcademySaveStore(session).write(recordOf(snapshot()));
        assert.equals(before + 12, session.femaleSystemState.giftAffection['gen-b'] ?? 0, '換存檔後同鍵要加');
    });

    suite.test('沒有寫入時不動好感', () => {
        const session = makeSession(new MemoryStorageAdapter());
        new GameAcademySaveStore(session).write(recordOf(snapshot({ outingBondFavorWrites: undefined, outingBondWriteKeys: undefined })));
        assert.equals(0, session.femaleSystemState.giftAffection['gen-b'] ?? 0);
    });

    return suite;
}
