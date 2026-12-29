/**
 * SaveRetention：收件匣舊存檔保留規則（PROG-2-12724；總PM 12/29 12:43）。純函式＋一層執行器，不碰資料庫。
 * 1. 每帳號留 20 份，其中正式版（驗證過）留 5 份；最新一份永遠不刪。
 * 2. 被擠掉的先標記，留 30 天，到期才可以刪。
 * 3. 重開前的最後一份不算在 20 份內，同樣留 30 天。
 * 刪除預設關閉：到期的只記錄「本來會刪哪些」，上線前由使用者確認後才打開。
 * 接到實際的存檔表要先加欄位（正式版、重開前、標記時間），屬於收件匣那一階段，這裡還沒接線。
 * Unity 對照：像自動存檔輪替（保留最近 N 格），但被擠掉的先進回收桶，過期才清。
 */
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface RetentionOptions {
    keep: number;
    keepOfficial: number;
    graceMs: number;
    deleteEnabled: boolean;
}

export const SAVE_RETENTION: Readonly<RetentionOptions> = Object.freeze({ keep: 20, keepOfficial: 5, graceMs: 30 * DAY_MS, deleteEnabled: false });

export interface RetentionRow {
    rev: number;
    createdAt: number;
    /** 驗證過的正式版 */
    official: boolean;
    /** 重新開始前的最後一份 */
    preRestart: boolean;
    /** 被擠掉、標記待刪的時間；沒有＝還沒標記 */
    markedAt?: number;
}

export interface RetentionPlan {
    keep: number[];
    /** 這次新標記待刪的 */
    mark: number[];
    /** 已標記、還在 30 天內的 */
    waiting: number[];
    /** 已標記滿 30 天、可以刪的 */
    purge: number[];
}

export function planSaveRetention(rows: readonly RetentionRow[], now: number, opts: Partial<RetentionOptions> = {}): RetentionPlan {
    const o = { ...SAVE_RETENTION, ...opts };
    const plan: RetentionPlan = { keep: [], mark: [], waiting: [], purge: [] };
    if (rows.length === 0) return plan;
    const latest = Math.max(...rows.map((r) => r.rev));
    const normal = rows.filter((r) => !r.preRestart).sort((a, b) => b.rev - a.rev);
    const kept = new Set<number>([latest]);
    for (const r of normal.filter((x) => x.official).slice(0, Math.max(0, o.keepOfficial))) kept.add(r.rev);
    for (const r of normal) {
        if (kept.size >= Math.max(1, o.keep)) break;
        kept.add(r.rev);
    }
    const expired = (r: RetentionRow) => r.markedAt !== undefined && now - r.markedAt >= o.graceMs;
    for (const r of [...rows].sort((a, b) => a.rev - b.rev)) {
        if (kept.has(r.rev)) { plan.keep.push(r.rev); continue; }
        if (r.preRestart) {
            if (expired(r)) plan.purge.push(r.rev);
            else { plan.keep.push(r.rev); if (r.markedAt === undefined) plan.mark.push(r.rev); }
            continue;
        }
        if (r.markedAt === undefined) plan.mark.push(r.rev);
        else if (expired(r)) plan.purge.push(r.rev);
        else plan.waiting.push(r.rev);
    }
    return plan;
}

export interface RetentionPort {
    mark(revs: number[], now: number): Promise<void>;
    remove(revs: number[]): Promise<void>;
    log(entry: { code: 'SAVE_RETENTION_WOULD_DELETE'; revs: number[] }): Promise<void>;
}

export async function runSaveRetention(rows: readonly RetentionRow[], now: number, port: RetentionPort, opts: Partial<RetentionOptions> = {}): Promise<RetentionPlan & { deleted: number[] }> {
    const o = { ...SAVE_RETENTION, ...opts };
    const plan = planSaveRetention(rows, now, o);
    if (plan.mark.length > 0) await port.mark(plan.mark, now);
    if (plan.purge.length === 0) return { ...plan, deleted: [] };
    if (!o.deleteEnabled) {
        await port.log({ code: 'SAVE_RETENTION_WOULD_DELETE', revs: plan.purge });
        return { ...plan, deleted: [] };
    }
    await port.remove(plan.purge);
    return { ...plan, deleted: plan.purge };
}
