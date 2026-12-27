/**
 * SaveIntegrationRoundTrip1208 — 12/08 新欄位存檔整合往返（只測試，不改存檔格式）
 *
 * 涵蓋 12/08 前後落地、寫進存檔的新欄位：
 * - honorWall（榮譽牆，#3458、#3491）
 * - gachaWallet／gachaPity（轉蛋存檔改走共用存檔介面，#3462）
 * - lifeSkills（生活檔案，#3485、#3499；練習存檔以技能 id 為鍵，#3502）
 * - roster 血緣欄位 mentorIds／shimenId（傳承舊存檔遷移，#2910）
 *
 * 鎖住：
 * 1. 新遊戲存檔填入各新欄位後，存檔、讀回、再由 GameSession 重建快照，新欄位全等。
 * 2. 12/07 以前格式（saveVersion 1.0.0、缺新欄位、舊血緣鍵）讀回時：新欄位得預設值，舊資料不掉。
 * 3. sync 白名單（#3497，/sync/delta 路徑白名單與頂層值型別）涵蓋所有新欄位，且路徑與值型別檢查通過。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PLAYER_SAVE_KEY, PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { SYNC_PATCH_ROOT_KEYS, validateSyncFullSaveKeys, validateSyncPatchPaths } from '../server/schema/sync06-patch-whitelist';
import type { HonorWallYearRecord } from '../assets/scripts/core/systems/HonorWallModel';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

type RawSave = Record<string, unknown>;

/** 12/08 新欄位（頂層）。lifeSkills 的練習經驗也以技能 id 為鍵，見下方 LIFE_SKILLS。 */
const NEW_TOP_LEVEL_KEYS = ['honorWall', 'gachaWallet', 'gachaPity', 'lifeSkills'] as const;

/** 練習經驗以正式武將 id（連字號）為鍵；底下是技能 id → 經驗。底線 id 會被視為舊生活層 id 遷移，不在此測。 */
const LIFE_SKILLS: Record<string, Record<string, number>> = {
    'gen-mother': { cooking_brew: 120, smithing: 40 },
    'gen-child': { fishing: 15 },
};

function roundTrip<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function sampleHonorRecord(year: number): HonorWallYearRecord {
    return {
        year,
        playerRank: 1,
        playerScore: 900,
        topThree: [
            { rank: 1, familyName: '甲家', leaderGeneralId: 'gen_mother', score: 900, isPlayer: true },
            { rank: 2, familyName: '乙家', leaderGeneralId: 'gen_other', score: 800, isPlayer: false },
        ],
        badgeUnlocked: 'badge_first',
        speechSummaryKey: 'honor.speech.test',
    };
}

function mother(): GeneralConfig {
    return {
        id: 'gen_mother', name: '母', faction: 'shu', hp: 1000, age: 30, gender: '女',
        vitality: 42, maxVitality: 100,
        primaryClass: 'Scholar', subClass: 'Warrior', careerClass: 'Scholar',
    } as unknown as GeneralConfig;
}

/** 新格式子代：含 mentorIds 與 shimenId／shimenName（傳承血緣欄位）。 */
function child(): GeneralConfig {
    return {
        id: 'gen_child', name: '子', faction: 'shu', hp: 800, age: 8, gender: '男',
        vitality: 50, maxVitality: 100,
        primaryClass: 'Warrior', subClass: 'Scholar', careerClass: 'Warrior',
        mentorIds: ['gen_mother'], shimenId: 'shimen_test', shimenName: '測試師門',
    } as unknown as GeneralConfig;
}

/** 填入所有 12/08 新欄位的新遊戲 session，回傳 session 與已寫入 lifeSkills 的原始快照。 */
function buildNewGameSnapshot(): { session: GameSession; snapshot: RawSave } {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([mother(), child()]));
    session.setHonorWallSlice({
        honorWallRecords: [sampleHonorRecord(1), sampleHonorRecord(2)],
        currentYearSnapshot: { ...sampleHonorRecord(3), isPreview: true } as unknown as HonorWallYearRecord,
    });
    session.setGachaWalletSave({
        gems: 120, gold: 3000, tickets: 2, bronze: 5, oracle: 1, mentorTickets: 4, scorePoints: 70,
    });
    session.setGachaPityBook({ pool_general: { pullCount: 17, lastSsrPull: 12 } });
    const snapshot = roundTrip(session.createSnapshot()) as unknown as RawSave;
    snapshot.lifeSkills = roundTrip(LIFE_SKILLS);
    return { session, snapshot };
}

function pick(raw: RawSave | PlayerSaveSnapshot, keys: readonly string[]): string {
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = (raw as Record<string, unknown>)[key];
    return JSON.stringify(out);
}

export function createSaveIntegrationRoundTrip1208Suite(): TestSuite {
    const suite = new TestSuite('SaveIntegrationRoundTrip1208 (12/08 新欄位存檔往返)');

    suite.test('新遊戲存檔：新欄位存檔→讀回全等，GameSession 重建快照後仍全等', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const { snapshot } = buildNewGameSnapshot();

        await service.save(snapshot as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        assert.isTrue(loaded !== null);
        assert.equals(pick(loaded!, NEW_TOP_LEVEL_KEYS), pick(snapshot, NEW_TOP_LEVEL_KEYS), '服務層讀回新欄位不全等');

        const restored = new GameSession();
        restored.setRosterStore(new InMemoryRosterStore());
        restored.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await restored.load());
        const rebuilt = restored.createSnapshot() as unknown as RawSave;
        assert.equals(pick(rebuilt, ['honorWall', 'gachaWallet', 'gachaPity']), pick(snapshot, ['honorWall', 'gachaWallet', 'gachaPity']), 'GameSession 重建後 honorWall／轉蛋欄位不全等');
        // lifeSkills 重建時會補上未練過技能的起始值（0），所以只比對原有每一格的經驗值不被改動
        const rebuiltLife = (rebuilt.lifeSkills ?? {}) as Record<string, Record<string, number>>;
        for (const [gen, skills] of Object.entries(LIFE_SKILLS)) {
            for (const [skill, exp] of Object.entries(skills)) {
                assert.equals(rebuiltLife[gen]?.[skill], exp, `練習經驗 ${gen}/${skill} 重建後不一致`);
            }
        }
    });

    suite.test('血緣欄位（roster mentorIds／shimenId）存讀往返保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        const { snapshot } = buildNewGameSnapshot();
        await service.save(snapshot as unknown as PlayerSaveSnapshot);
        const loaded = await service.load();
        const roster = (loaded!.roster as unknown as Array<Record<string, unknown>>);
        const loadedChild = roster.find((g) => g.id === 'gen_child');
        assert.isTrue(loadedChild !== undefined, '子代遺失');
        assert.equals(JSON.stringify(loadedChild!.mentorIds), JSON.stringify(['gen_mother']));
        assert.equals(loadedChild!.shimenId, 'shimen_test');
        assert.equals(loadedChild!.shimenName, '測試師門');
    });

    suite.test('12/07 以前舊格式存檔：新欄位補預設值，舊資料不掉，舊血緣鍵遷移', async () => {
        const adapter = new MemoryStorageAdapter();
        const { snapshot } = buildNewGameSnapshot();
        // 模擬 12/07 以前的存檔：版號 1.0.0、缺所有新欄位、血緣用舊鍵
        const legacy: RawSave = { ...snapshot };
        for (const key of NEW_TOP_LEVEL_KEYS) delete legacy[key];
        legacy.saveVersion = '1.0.0';
        legacy.discoveryLevel = 7;
        legacy.roster = [
            { ...(mother() as unknown as RawSave) },
            {
                ...(child() as unknown as RawSave),
                mentorIds: undefined, shimenId: undefined, shimenName: undefined,
                fatherId: 'gen_mother', clanId: 'clan_old', clanName: '舊世家',
            },
        ];
        await adapter.set(PLAYER_SAVE_KEY, legacy);

        const service = new PlayerSaveService(adapter);
        const loaded = await service.load();
        assert.isTrue(loaded !== null, '舊檔讀回失敗');

        // 新欄位預設值：未寫入時讀回為空或未定義
        assert.isTrue(loaded!.gachaWallet === undefined, 'gachaWallet 舊檔應為 undefined');
        assert.isTrue(Object.keys(loaded!.gachaPity ?? {}).length === 0, 'gachaPity 舊檔應為空');
        assert.isTrue(loaded!.lifeSkills === undefined || Object.keys(loaded!.lifeSkills).length === 0, 'lifeSkills 舊檔應為空');

        // 舊資料不掉
        assert.equals(loaded!.discoveryLevel, 7, 'discoveryLevel 遺失');
        assert.equals(loaded!.roster.length, 2, '名冊人數遺失');
        assert.equals(loaded!.roster.find((g) => g.id === 'gen_mother')!.name, '母', '母親姓名遺失');

        // 舊血緣鍵遷移：fatherId → mentorIds，clanId → shimenId
        const migratedChild = (loaded!.roster as unknown as Array<Record<string, unknown>>).find((g) => g.id === 'gen_child')!;
        assert.isTrue(Array.isArray(migratedChild.mentorIds) && (migratedChild.mentorIds as string[]).includes('gen_mother'), 'fatherId 未遷到 mentorIds');
        assert.equals(migratedChild.shimenId, 'clan_old', 'clanId 未遷到 shimenId');
        assert.isTrue(migratedChild.clanId === undefined && migratedChild.clanName === undefined, '舊世家鍵 clanId／clanName 未刪除');
    });

    suite.test('sync 白名單（#3497）：新欄位都在白名單內，值型別與路徑通過', () => {
        const { snapshot } = buildNewGameSnapshot();
        for (const key of NEW_TOP_LEVEL_KEYS) {
            assert.isTrue(SYNC_PATCH_ROOT_KEYS.includes(key), `${key} 不在 SYNC_PATCH_ROOT_KEYS，同步會被拒`);
            const err = validateSyncPatchPaths([{ op: 'replace', path: `/${key}`, value: snapshot[key] }]);
            assert.isTrue(err === null, `${key} 路徑或值型別被拒：${String(err)}`);
        }
        // 練習經驗以技能 id 為鍵：巢狀路徑（lifeSkills/<武將>/<技能>）也要通過
        const nested = validateSyncPatchPaths([{ op: 'replace', path: '/lifeSkills/gen_mother/skill_cook', value: 130 }]);
        assert.isTrue(nested === null, `lifeSkills 巢狀路徑被拒：${String(nested)}`);
        // 整份存檔的頂層欄位全部在白名單內
        // worldCityOwners 延後上傳（SyncDeltaDefer），白名單暫缺，這裡不計入
        const { worldCityOwners: _deferred, ...uploadable } = snapshot as RawSave;
        assert.isTrue(validateSyncFullSaveKeys(uploadable) === null, '整份存檔含白名單外頂層欄位');
    });

    return suite;
}
