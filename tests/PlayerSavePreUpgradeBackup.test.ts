/**
 * PlayerSave 升版前備份與還原（PM 12/18 裁定 (b) 升級版）
 *
 * 涵蓋：讀到舊版主檔時另存 `player.save.pre-upgrade`（只留一份、標明來源版本）；
 * 同目標版本的備份不被降級存檔覆寫；最新版不備份；restorePreUpgradeBackup 還原與錯誤分支；clear 一併清除。
 */
import { assert, TestSuite } from './TestRunner';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { buildPreUpgradeBackup, isPreUpgradeBackup } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { PLAYER_SAVE_SCHEMA_VERSION } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';

const PRE_UPGRADE_KEY = 'player.save.pre-upgrade';

/** 可通過 validatePlayerSaveSnapshot 的最小 1.1.0 存檔（沿用 SaveCompatTotal 的欄位做法） */
function minimalSave1_1_0(): Record<string, unknown> {
    return {
        schemaVersion: PLAYER_SAVE_SCHEMA_VERSION,
        saveVersion: '1.1.0',
        savedAt: '2026-01-01T00:00:00.000Z',
        gameTime: createInitialGameTimeState(),
        roster: [{ id: 'G1', name: '甲', surname: '李' }],
        discoveryLevel: 2,
        discoveryExp: 5,
        clearedStageIds: ['encounter-001'],
        economy: { treasury: { gold: 500, grain: 300 }, personalGold: { G1: 20 } },
        familyState: { v: 1, members: [], branches: [], silver: 80 },
    };
}

export function createPlayerSavePreUpgradeBackupSuite(): TestSuite {
    const suite = new TestSuite('PlayerSave 升版前備份與還原');

    suite.test('buildPreUpgradeBackup：1.1.0 回傳備份（標明來源與目標版本）；1.2.0 回傳 null', () => {
        const before = minimalSave1_1_0();
        const backup = buildPreUpgradeBackup(before, '2026-12-18T00:00:00.000Z');
        assert.isTrue(backup !== null, '1.1.0 應需要備份');
        assert.equals('1.1.0', backup!.sourceVersion);
        assert.equals('1.2.0', backup!.targetVersion);
        assert.equals(JSON.stringify(before), JSON.stringify(backup!.snapshot));
        assert.isTrue(buildPreUpgradeBackup({ ...before, saveVersion: '1.2.0' }, 'x') === null, '最新版不備份');
    });

    suite.test('isPreUpgradeBackup：形狀不符（缺欄位、snapshot 非物件）視為無效', () => {
        assert.isFalse(isPreUpgradeBackup(null));
        assert.isFalse(isPreUpgradeBackup({ sourceVersion: '1.1.0', targetVersion: '1.2.0', backedUpAt: 'x', snapshot: [] }));
        assert.isFalse(isPreUpgradeBackup({ sourceVersion: '1.1.0', targetVersion: '1.2.0', snapshot: {} }));
        assert.isTrue(isPreUpgradeBackup({ sourceVersion: '1.1.0', targetVersion: '1.2.0', backedUpAt: 'x', snapshot: {} }));
    });

    suite.test('讀到 1.1.0 主檔：另存 player.save.pre-upgrade，主檔本身不被改寫', async () => {
        const adapter = new MemoryStorageAdapter();
        const before = minimalSave1_1_0();
        await adapter.init();
        await adapter.set('player.save', before);
        const service = new PlayerSaveService(adapter);
        const loaded = await service.load();
        assert.isTrue(loaded !== null, '應讀入成功');
        const backup = await adapter.get<unknown>(PRE_UPGRADE_KEY);
        assert.isTrue(isPreUpgradeBackup(backup), '應有合法的升版前備份');
        assert.equals('1.1.0', (backup as { sourceVersion: string }).sourceVersion);
        assert.equals('1.1.0', (await adapter.get<{ saveVersion: string }>('player.save'))!.saveVersion);
    });

    suite.test('同目標版本的備份不被降級存檔覆寫（舊版寫回丟欄位後仍保留升版前原檔）', async () => {
        const adapter = new MemoryStorageAdapter();
        await adapter.init();
        await adapter.set('player.save', minimalSave1_1_0());
        const service = new PlayerSaveService(adapter);
        await service.load();
        const first = await adapter.get<{ backedUpAt: string }>(PRE_UPGRADE_KEY);
        await adapter.set(PRE_UPGRADE_KEY, { ...first!, backedUpAt: 'SENTINEL' });
        await adapter.set('player.save', minimalSave1_1_0());
        await service.load();
        const again = await adapter.get<{ backedUpAt: string }>(PRE_UPGRADE_KEY);
        assert.equals('SENTINEL', again!.backedUpAt, '已有同目標版本的備份時不應覆寫');
    });

    suite.test('restorePreUpgradeBackup：無備份回 NO_BACKUP；格式壞掉回 BACKUP_INVALID；有效則還原主檔', async () => {
        const adapter = new MemoryStorageAdapter();
        await adapter.init();
        const service = new PlayerSaveService(adapter);
        assert.equals('NO_BACKUP', await service.restorePreUpgradeBackup());
        await adapter.set(PRE_UPGRADE_KEY, { junk: true });
        assert.equals('BACKUP_INVALID', await service.restorePreUpgradeBackup());

        const before = minimalSave1_1_0();
        await adapter.set(PRE_UPGRADE_KEY, buildPreUpgradeBackup(before, 'T')!);
        await adapter.set('player.save', { saveVersion: '1.2.0', broken: true });
        assert.equals('RESTORED', await service.restorePreUpgradeBackup());
        const main = await adapter.get<Record<string, unknown>>('player.save');
        assert.equals(JSON.stringify(before), JSON.stringify(main));
    });

    suite.test('restorePreUpgradeBackup：備份內容無效（缺必要存檔欄位）回 BACKUP_INVALID 且不動主檔', async () => {
        const adapter = new MemoryStorageAdapter();
        await adapter.init();
        const service = new PlayerSaveService(adapter);
        const mainBefore = { keep: 'me' };
        await adapter.set('player.save', mainBefore);
        await adapter.set(PRE_UPGRADE_KEY, { sourceVersion: '1.1.0', targetVersion: '1.2.0', backedUpAt: 'T', snapshot: { saveVersion: '1.1.0' } });
        assert.equals('BACKUP_INVALID', await service.restorePreUpgradeBackup());
        assert.equals(JSON.stringify(mainBefore), JSON.stringify(await adapter.get('player.save')));
    });

    suite.test('clear() 一併清除升版前備份', async () => {
        const adapter = new MemoryStorageAdapter();
        await adapter.init();
        await adapter.set('player.save', minimalSave1_1_0());
        const service = new PlayerSaveService(adapter);
        await service.load();
        assert.isTrue((await adapter.get(PRE_UPGRADE_KEY)) !== null, '前置：應已有備份');
        await service.clear();
        assert.isTrue((await adapter.get(PRE_UPGRADE_KEY)) === null, 'clear 後備份應被清除');
    });

    return suite;
}
