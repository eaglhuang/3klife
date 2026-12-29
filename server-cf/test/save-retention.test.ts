/**
 * PROG-2-12724：收件匣舊存檔保留規則（總PM 12/29 12:43；使用者 12/29 13:46「兩件都做並回信」）。
 * 1. 每帳號留 20 份，其中正式版留 5 份；最後一份不刪。
 * 2. 被擠掉的先標記，留 30 天，到期才真刪。
 * 3. 重開前的最後一份要保留，不算在 20 份內，同樣留 30 天。
 * 刪除預設關閉：先只記錄「本來會刪哪些」，不實際刪。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { describe, expect, it } from 'vitest';
import { DAY_MS, SAVE_RETENTION, planSaveRetention, runSaveRetention, type RetentionRow } from '../src/do/SaveRetention';

const row = (rev: number, extra: Partial<RetentionRow> = {}): RetentionRow => ({ rev, createdAt: rev * 1000, official: false, preRestart: false, ...extra });
const many = (n: number, extra: (rev: number) => Partial<RetentionRow> = () => ({})) => Array.from({ length: n }, (_, i) => row(i + 1, extra(i + 1)));

describe('收件匣舊存檔保留規則（PROG-2-12724）', () => {
    it('預設：20 份、正式版 5 份、寬限 30 天、刪除關閉', () => {
        expect(SAVE_RETENTION).toEqual({ keep: 20, keepOfficial: 5, graceMs: 30 * DAY_MS, deleteEnabled: false });
    });

    it('不到 20 份：全留，不標記', () => {
        const plan = planSaveRetention(many(20), 0);
        expect(plan.mark).toEqual([]);
        expect(plan.purge).toEqual([]);
        expect(plan.keep).toHaveLength(20);
    });

    it('超過 20 份：最舊的標記，不立刻刪', () => {
        const plan = planSaveRetention(many(23), 0);
        expect(plan.mark).toEqual([1, 2, 3]);
        expect(plan.purge).toEqual([]);
    });

    it('正式版留 5 份：舊的正式版就算擠出前 20 也保留', () => {
        const rows = many(30, (rev) => (rev <= 6 ? { official: true } : {}));
        const plan = planSaveRetention(rows, 0);
        // 正式版 2..6 是最新 5 份正式版，要留；1 號正式版超過 5 份，照一般規則擠掉
        for (const rev of [2, 3, 4, 5, 6]) expect(plan.keep).toContain(rev);
        expect(plan.keep).toHaveLength(20);
        expect(plan.mark).toContain(1);
        expect(plan.keep).toContain(30);
    });

    it('最後一份不刪：就算只剩一份、或設定成 0 份也留', () => {
        expect(planSaveRetention([row(1, { markedAt: 0 })], 999 * DAY_MS, { keep: 0, keepOfficial: 0 }).keep).toEqual([1]);
    });

    it('標記滿 30 天才可以刪；不到 30 天繼續留著', () => {
        const rows = [...many(20).map((r) => ({ ...r, rev: r.rev + 2 })), row(1, { markedAt: 0 }), row(2, { markedAt: 10 * DAY_MS })];
        const plan = planSaveRetention(rows, 30 * DAY_MS);
        expect(plan.purge).toEqual([1]);
        expect(plan.mark).toEqual([]);
        expect(plan.waiting).toEqual([2]);
    });

    it('重開前的最後一份：不算在 20 份內，30 天後才可以刪', () => {
        const rows = [...many(20).map((r) => ({ ...r, rev: r.rev + 1 })), row(1, { preRestart: true, markedAt: 0 })];
        expect(planSaveRetention(rows, 29 * DAY_MS).keep).toContain(1);
        expect(planSaveRetention(rows, 29 * DAY_MS).keep).toHaveLength(21);
        expect(planSaveRetention(rows, 30 * DAY_MS).purge).toEqual([1]);
    });

    it('刪除關閉：只記錄本來會刪哪些，一份都不刪', async () => {
        const deleted: number[] = [];
        const logged: unknown[] = [];
        const rows = [...many(20).map((r) => ({ ...r, rev: r.rev + 1 })), row(1, { markedAt: 0 })];
        const out = await runSaveRetention(rows, 31 * DAY_MS, {
            mark: async () => undefined,
            remove: async (revs) => { deleted.push(...revs); },
            log: async (entry) => { logged.push(entry); },
        });
        expect(deleted).toEqual([]);
        expect(out.deleted).toEqual([]);
        expect(logged).toEqual([{ code: 'SAVE_RETENTION_WOULD_DELETE', revs: [1] }]);
    });

    it('刪除打開（上線前使用者確認後才會開）：到期的才刪', async () => {
        const deleted: number[] = [];
        const rows = [...many(20).map((r) => ({ ...r, rev: r.rev + 1 })), row(1, { markedAt: 0 })];
        const out = await runSaveRetention(rows, 31 * DAY_MS, {
            mark: async () => undefined,
            remove: async (revs) => { deleted.push(...revs); },
            log: async () => undefined,
        }, { deleteEnabled: true });
        expect(deleted).toEqual([1]);
        expect(out.deleted).toEqual([1]);
    });
});
