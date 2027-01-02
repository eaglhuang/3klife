// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §2；PROG-2-12731（總PM 2027-01-01 11:42 第 6 題）
/**
 * OutboxTrim — 命令佇列太大時的清理。預設關閉，v66 公開後才排執行。
 * 1. 沒打開或沒超過上限：不動。
 * 2. 先把整份佇列交給 backup 另存；備份失敗就不動。
 * 3. 合併同類命令（CommandOutbox.compact，不刪任何紀錄，效果總數不變）。
 * 4. 合併後還超過：呼叫 onStillOver 提示玩家連線上傳，照樣能玩。
 * 備份可用 restoreOutboxBackup 還原。
 *
 * Unity 對照：像存檔前先 File.Copy 一份 .bak，再做壓縮整理。
 */
import type { CommandOutbox, CommandOutboxData } from './CommandOutbox';

export interface OutboxTrimOptions {
    enabled: boolean;
    limitBytes: number;
    backup: (data: CommandOutboxData) => Promise<boolean>;
    onStillOver?: (bytes: number) => void;
}

export const OUTBOX_TRIM_DEFAULT: Readonly<Pick<OutboxTrimOptions, 'enabled' | 'limitBytes'>> = Object.freeze({
    enabled: false,
    limitBytes: 1024 * 1024,
});

export type OutboxTrimResult =
    | { kind: 'off' | 'under' | 'backup_failed'; before: number; after: number }
    | { kind: 'compacted' | 'still_over'; before: number; after: number; merged: number };

/** 佇列存進存檔時的大小（JSON 字元數，約等於位元組數） */
export function outboxBytes(outbox: CommandOutbox): number {
    return JSON.stringify(outbox.serialize()).length;
}

export async function trimOutbox(outbox: CommandOutbox, opts: OutboxTrimOptions): Promise<OutboxTrimResult> {
    const before = outboxBytes(outbox);
    if (!opts.enabled) return { kind: 'off', before, after: before };
    if (before <= opts.limitBytes) return { kind: 'under', before, after: before };
    let ok = false;
    try {
        ok = await opts.backup(outbox.serialize());
    } catch {
        ok = false;
    }
    if (!ok) return { kind: 'backup_failed', before, after: before };
    const merged = outbox.compact();
    const after = outboxBytes(outbox);
    if (after > opts.limitBytes) {
        opts.onStillOver?.(after);
        return { kind: 'still_over', before, after, merged };
    }
    return { kind: 'compacted', before, after, merged };
}

/** 從備份還原整份佇列；備份格式不對回 false、不動 */
export function restoreOutboxBackup(outbox: CommandOutbox, backup: unknown): boolean {
    if (!backup || typeof backup !== 'object' || !Array.isArray((backup as Partial<CommandOutboxData>).records)) return false;
    outbox.restore(backup);
    return true;
}
