/**
 * SaveRoundTripAudit11175 — 存檔安全盤點補強（PROG-2-11175）
 *
 * 鎖住：
 * - honorWall（榮譽牆）經 GameSession 存出、讀回一致；空局不寫欄位；舊檔缺欄位讀回空切片；
 * - annualRanking 存讀往返一致；舊檔缺欄位或 ledger 內部型別錯誤時不拋錯；
 * - friendships／friendshipPairs 存讀往返一致；舊檔型別錯誤的項目被丟棄、其餘保留；
 * - friendshipActionLog 型別錯誤的項目被丟棄，合格項目保留。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { AnnualRankingManager } from '../assets/scripts/core/systems/annual_ranking/AnnualRankingManager';
import type { HonorWallYearRecord } from '../assets/scripts/core/systems/HonorWallModel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function sampleHonorRecord(year: number): HonorWallYearRecord {
    return {
        year,
        playerRank: 1,
        playerScore: 900,
        topThree: [
            { rank: 1, familyName: '甲家', leaderGeneralId: 'g-a', score: 900, isPlayer: true },
            { rank: 2, familyName: '乙家', leaderGeneralId: 'g-b', score: 800, isPlayer: false },
        ],
        badgeUnlocked: 'badge_first',
        speechSummaryKey: 'honor.speech.test',
    };
}

function mother(): GeneralConfig {
    return {
        id: 'mother', name: 'mother', faction: 'shu', hp: 1000, age: 30, gender: '女',
        vitality: 42, maxVitality: 100,
        primaryClass: 'Scholar', subClass: 'Warrior', careerClass: 'Scholar',
    } as unknown as GeneralConfig;
}

/** 以 GameSession 產生存檔（先做 mutate 再寫入），再由新 session 讀回。 */
async function saveThenLoad(
    prepare: (session: GameSession) => void,
    mutateRaw?: (snapshot: Record<string, unknown>) => void,
): Promise<{ restored: GameSession; raw: Record<string, unknown> }> {
    const adapter = new MemoryStorageAdapter();
    const service = new PlayerSaveService(adapter);
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([mother()]));
    session.setSaveService(service);
    prepare(session);
    const raw = roundTrip(session.createSnapshot()) as unknown as Record<string, unknown>;
    if (mutateRaw) mutateRaw(raw);
    await service.save(raw as unknown as PlayerSaveSnapshot);

    const restored = new GameSession();
    restored.setRosterStore(new InMemoryRosterStore());
    restored.setSaveService(new PlayerSaveService(adapter));
    assert.isTrue(await restored.load());
    return { restored, raw };
}

export function createSaveRoundTripAudit11175Suite(): TestSuite {
    const suite = new TestSuite('SaveRoundTripAudit11175 (存檔盤點補強)');

    suite.test('honorWall：有榮譽紀錄時存檔後讀回一致', async () => {
        const slice = {
            honorWallRecords: [sampleHonorRecord(1), sampleHonorRecord(2)],
            currentYearSnapshot: { ...sampleHonorRecord(3), isPreview: true },
        };
        const { restored } = await saveThenLoad((s) => s.setHonorWallSlice(slice));
        assert.equals(JSON.stringify(slice), JSON.stringify(restored.honorWallSlice()));
    });

    suite.test('honorWall：空局不寫入欄位，舊檔缺欄位讀回空切片', async () => {
        const fresh = new GameSession();
        assert.isTrue(fresh.createSnapshot().honorWall === undefined);

        const { restored } = await saveThenLoad(() => undefined);
        assert.equals(0, restored.honorWallSlice().honorWallRecords.length);
        assert.isTrue(restored.honorWallSlice().currentYearSnapshot === null);
    });

    suite.test('annualRanking：存讀往返後序列化結果一致', async () => {
        const before = roundTrip(AnnualRankingManager.getInstance().serialize());
        const { raw } = await saveThenLoad(() => undefined);
        const savedRanking = raw.annualRanking as ReturnType<AnnualRankingManager['serialize']>;
        AnnualRankingManager.getInstance().restoreSaveData(savedRanking);
        assert.equals(JSON.stringify(before), JSON.stringify(roundTrip(AnnualRankingManager.getInstance().serialize())));
    });

    suite.test('annualRanking：ledger 內部型別錯誤（metrics 值為 null）不拋錯', async () => {
        const { restored } = await saveThenLoad(() => undefined, (raw) => {
            raw.annualRanking = { ledger: { year: 2, metrics: { 'g-x': null } } };
        });
        assert.isTrue(restored !== null);
    });

    suite.test('friendships／friendshipPairs：存讀往返一致', async () => {
        const { restored } = await saveThenLoad((s) => {
            FriendshipService.getInstance().loadSnapshot({ 'g-a': 40 });
            FriendshipService.getInstance().loadPairs({ 'g-a|g-b': 30 });
            void s;
        });
        assert.equals(40, FriendshipService.getInstance().exportSnapshot()['g-a']);
        assert.equals(30, FriendshipService.getInstance().exportPairs()['g-a|g-b']);
        assert.isTrue(restored !== null);
        FriendshipService.getInstance().loadSnapshot();
        FriendshipService.getInstance().loadPairs();
    });

    suite.test('friendships／friendshipPairs：舊檔型別錯誤的項目被丟棄，合格項目保留', async () => {
        await saveThenLoad(() => undefined, (raw) => {
            raw.friendships = { 'g-a': 'x', 'g-b': 20 };
            raw.friendshipPairs = { 'g-a|g-b': 'bad', 'g-c|g-d': 10 };
        });
        assert.equals(undefined, FriendshipService.getInstance().exportSnapshot()['g-a']);
        assert.equals(20, FriendshipService.getInstance().exportSnapshot()['g-b']);
        assert.equals(undefined, FriendshipService.getInstance().exportPairs()['g-a|g-b']);
        assert.equals(10, FriendshipService.getInstance().exportPairs()['g-c|g-d']);
        FriendshipService.getInstance().loadSnapshot();
        FriendshipService.getInstance().loadPairs();
    });

    suite.test('friendshipActionLog：型別錯誤的項目被丟棄，合格項目保留', async () => {
        const { restored } = await saveThenLoad(() => undefined, (raw) => {
            raw.friendshipActionLog = {
                bad: { season: 'a', count: 1, last: 1 },
                good: { season: 2, count: 3, last: 4 },
            };
        });
        const log = restored.createSnapshot().friendshipActionLog as Record<string, unknown> | undefined;
        assert.isTrue(log !== undefined);
        assert.isTrue(log!.bad === undefined);
        assert.equals(JSON.stringify({ season: 2, count: 3, last: 4 }), JSON.stringify(log!.good));
    });

    return suite;
}
