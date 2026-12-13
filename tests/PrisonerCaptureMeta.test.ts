/**
 * PrisonerCaptureMeta.test.ts — 俘虜被俘季數與所屬勢力（選填欄位）資料測試（PROG-2-11262）
 *
 * 只測資料：待處置／關押名單帶 capturedSeason、factionId；收押沿用；存讀檔保留；舊存檔缺欄位與壞值不壞檔。
 * Unity 對照：像在 SaveData 的俘虜結構多加兩個可空欄位，舊檔讀進來仍是空值。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { normalizePrisonState } from '../assets/scripts/core/systems/PrisonerOfWar';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, extra: Record<string, unknown> = {}): GeneralConfig {
    return { id, name: id, faction: 'wei', rarityTier: 'rare', cha: 30, luk: 20, int: 20, pol: 20, loyalty: 40, ...extra } as unknown as GeneralConfig;
}

function build(adapter: MemoryStorageAdapter): GameSession {
    const s = new GameSession(3);
    s.setRosterStore(new InMemoryRosterStore([general('lead', { faction: 'shu' })]));
    s.setSaveService(new PlayerSaveService(adapter));
    return s;
}

export function createPrisonerCaptureMetaSuite(): TestSuite {
    const suite = new TestSuite('PrisonerCaptureMeta (PROG-2-11262 俘虜被俘季數與勢力)');

    suite.test('舊存檔缺欄位：正規化後不帶新欄位，既有欄位不變', () => {
        const state = normalizePrisonState({
            pending: [{ record: { targetUid: 'a' }, target: {} }],
            prisoners: [{ targetUid: 'b', targetName: '乙', imprisonedSeason: 3, yieldPerSeason: { intel: 1, resource: 2 } }],
        });
        assert.equals(undefined, state.pending[0].capturedSeason);
        assert.equals(undefined, state.pending[0].factionId);
        assert.equals(undefined, state.prisoners[0].capturedSeason);
        assert.equals(undefined, state.prisoners[0].factionId);
        assert.equals(3, state.prisoners[0].imprisonedSeason);
    });

    suite.test('壞值被丟掉：負數季數、空字串或非字串勢力不帶；小數季數向下取整；正確值保留', () => {
        const state = normalizePrisonState({
            pending: [{ record: { targetUid: 'a' }, target: {}, capturedSeason: -1, factionId: '' }],
            prisoners: [
                { targetUid: 'b', targetName: '乙', imprisonedSeason: 1, yieldPerSeason: { intel: 0, resource: 0 }, capturedSeason: 4.7, factionId: 42 },
                { targetUid: 'c', targetName: '丙', imprisonedSeason: 1, yieldPerSeason: { intel: 0, resource: 0 }, capturedSeason: 6, factionId: 'wu' },
            ],
        });
        assert.equals(undefined, state.pending[0].capturedSeason);
        assert.equals(undefined, state.pending[0].factionId);
        assert.equals(4, state.prisoners[0].capturedSeason, '小數向下取整');
        assert.equals(undefined, state.prisoners[0].factionId, '非字串勢力不取');
        assert.equals(6, state.prisoners[1].capturedSeason);
        assert.equals('wu', state.prisoners[1].factionId);
    });

    suite.test('捕獲寫入：待處置帶敵將勢力與被俘季數；收押沿用同一份資料', async () => {
        const session = build(new MemoryStorageAdapter());
        await session.capturePrisoner(general('zhang-he', { faction: 'wei' }));
        const pending = session.prison.pending[0];
        assert.equals('wei', pending.factionId);
        assert.equals('number', typeof pending.capturedSeason);

        await session.resolvePrisoner('zhang-he', 'imprison');
        const entry = session.prison.prisoners.find((p) => p.targetUid === 'zhang-he');
        assert.isTrue(entry !== undefined, '已收押');
        assert.equals('wei', entry!.factionId);
        assert.equals(pending.capturedSeason, entry!.capturedSeason, '收押沿用被俘季數');
    });

    suite.test('敵將資料沒有勢力時不寫 factionId，不自創對照', async () => {
        const session = build(new MemoryStorageAdapter());
        await session.capturePrisoner(general('nofaction', { faction: undefined }));
        const pending = session.prison.pending[0];
        assert.equals(undefined, pending.factionId);
        assert.equals('number', typeof pending.capturedSeason);
    });

    suite.test('存讀檔往返保留新欄位；讀回的 prison 仍是副本', async () => {
        const adapter = new MemoryStorageAdapter();
        const a = build(adapter);
        await a.capturePrisoner(general('zhang-he', { faction: 'wei' }));
        await a.capturePrisoner(general('lu-bu', { faction: 'lu' }));
        await a.resolvePrisoner('lu-bu', 'imprison');
        await a.save();

        const b = build(adapter);
        assert.isTrue(await b.load());
        const pending = b.prison.pending.find((p) => p.record.targetUid === 'zhang-he');
        assert.equals('wei', pending!.factionId);
        assert.equals('number', typeof pending!.capturedSeason);
        const jailed = b.prison.prisoners.find((p) => p.targetUid === 'lu-bu');
        assert.equals('lu', jailed!.factionId);
        assert.equals('number', typeof jailed!.capturedSeason);

        const copy = b.prison;
        copy.pending[0].factionId = 'tampered';
        assert.equals('wei', b.prison.pending.find((p) => p.record.targetUid === 'zhang-he')!.factionId, 'getter 回傳副本');
    });

    return suite;
}
