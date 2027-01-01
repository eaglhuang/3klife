/**
 * ProgressTakeover.test.ts — 舊手機進度被另一台接走（總PM 2027-01-01 13:22 選 B）
 *
 * 伺服器回 E717：先在本機留一份備份，成功才跳提示；備份失敗只提示、不能接回（不可直接蓋掉）。
 * 提示期間暫停上傳、不重複入帳；按「接回雲端進度」才換成雲端那份。
 */
import { TestSuite, assert } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY, PLAYER_SAVE_TAKEOVER_SUFFIX, createPlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { ProgressTakeover, PROGRESS_TAKEOVER_TEXT } from '../assets/scripts/core/api/remote/ProgressTakeover';
import type { UploadResult } from '../assets/scripts/core/api/remote/CommandUploader';

const TAKEN: UploadResult = { kind: 'rejected', errorCode: 'E717' };

function snapshotWith(stageId: string, generals: string[]) {
    const roster = generals.map((id) => ({ id, name: id })) as unknown as Parameters<typeof createPlayerSaveSnapshot>[1];
    return createPlayerSaveSnapshot(createInitialGameTimeState(), roster, new Date(0), undefined, [], null, 1, undefined, 0, undefined, 0, [stageId]);
}

function harness(backupOk = true) {
    const log: string[] = [];
    const t = new ProgressTakeover({
        backup: async () => { log.push('backup'); return backupOk; },
        prompt: (text, canRejoin) => { log.push(`prompt:${text.message}|${text.button}|${canRejoin}`); },
        rejoin: async () => { log.push('rejoin'); return true; },
    });
    return { t, log };
}

export function createProgressTakeoverSuite(): TestSuite {
    const suite = new TestSuite('ProgressTakeover (舊手機進度被接走 E717)');

    suite.test('提示用字照總PM 定稿', async () => {
        assert.equals('這台手機的進度，已經被另一台手機接走了。', PROGRESS_TAKEOVER_TEXT.message);
        assert.equals('接回雲端進度', PROGRESS_TAKEOVER_TEXT.button);
    });

    suite.test('收到 E717：先備份、再提示，上傳暫停', async () => {
        const { t, log } = harness(true);
        assert.isFalse(t.uploadsPaused);
        await t.onUploadResult(TAKEN);
        assert.equals(JSON.stringify(['backup', `prompt:${PROGRESS_TAKEOVER_TEXT.message}|${PROGRESS_TAKEOVER_TEXT.button}|true`]), JSON.stringify(log));
        assert.isTrue(t.uploadsPaused);
        await t.onUploadResult(TAKEN);
        assert.equals(2, log.length, '同一次只備份、提示一回');
    });

    suite.test('其他結果不理會', async () => {
        const { t, log } = harness(true);
        await t.onUploadResult({ kind: 'rejected', errorCode: 'E102' });
        await t.onUploadResult({ kind: 'offline' });
        await t.onUploadResult({ kind: 'ok', acked: 1, adjusted: [], saveRev: 1 });
        assert.equals(0, log.length);
        assert.isFalse(t.uploadsPaused);
    });

    suite.test('按接回：備份過才換成雲端進度，之後恢復上傳', async () => {
        const { t, log } = harness(true);
        assert.isFalse(await t.pressRejoin(), '沒有提示時按不動');
        await t.onUploadResult(TAKEN);
        assert.isTrue(await t.pressRejoin());
        assert.equals('rejoin', log[log.length - 1]);
        assert.isFalse(t.uploadsPaused);
    });

    suite.test('備份失敗：照樣提示但不能接回，上傳維持暫停', async () => {
        const { t, log } = harness(false);
        await t.onUploadResult(TAKEN);
        assert.equals(`prompt:${PROGRESS_TAKEOVER_TEXT.message}|${PROGRESS_TAKEOVER_TEXT.button}|false`, log[1]);
        assert.isFalse(await t.pressRejoin());
        assert.isFalse(log.includes('rejoin'));
        assert.isTrue(t.uploadsPaused);
    });

    suite.test('存檔服務的接走前備份：主檔不動，備份鍵讀得回同一份', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        assert.isFalse(await service.backupBeforeTakeover(1000), '沒有存檔不備份');
        await service.save(snapshotWith('s1', ['a', 'b']));
        const before = JSON.stringify(await adapter.get(PLAYER_SAVE_KEY));
        assert.isTrue(await service.backupBeforeTakeover(2000));
        assert.equals(before, JSON.stringify(await adapter.get(PLAYER_SAVE_KEY)));
        const kept = await adapter.get<{ savedAt: number; snapshot: { roster: unknown[] } }>(PLAYER_SAVE_KEY + PLAYER_SAVE_TAKEOVER_SUFFIX);
        assert.equals(2000, kept?.savedAt ?? 0);
        assert.equals(2, kept?.snapshot.roster.length ?? 0);
    });

    return suite;
}
