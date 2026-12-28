// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §2 兩條佇列、§3 命令紀錄；PROG-2-11662
/**
 * CommandOutbox — B 級命令紀錄的持久化佇列（doc_spec_1609 §2）。
 *
 * - 一筆都不丟、不設上限；只在超過門檻時把「同類、可交換順序」的連續紀錄合併壓縮。
 * - 涉及亂數（有 seedRef）的紀錄一律不合併（戰鬥、抽取、培育擲骰）。
 * - 持久化不在這裡做：內容由 OutboxSaveStore 跟著存檔同一次寫入（狀態與命令不會一個有一個沒有）。
 * - 和遙測佇列無關：遙測可丟，命令不可丟，兩者不共用程式也不共用存放位置。
 *
 * Unity 對照：像把玩家操作寫進一個 ScriptableObject 日誌，跟存檔一起序列化；上傳成功才從頭刪掉。
 */
import type { CommandRecord } from '../../../shared/api/ServerProtocol';

/** 存檔裡的 outbox 欄位格式 */
export interface CommandOutboxData {
    v: 1;
    /** 伺服器確認過的最大序號；之後的序號從這裡 +1 */
    ackedSeq: number;
    records: CommandRecord[];
    /** 曾送出、尚未確認的最大序號；只有上傳過才寫（單機存檔沒有這個欄位） */
    sentSeq?: number;
}

/** 合併規則：只能合併同類、可交換順序的命令（例：同一幣別的連續免費收入） */
export interface CompactRule {
    name: string;
    canMerge(a: CommandRecord, b: CommandRecord): boolean;
    /** 回傳合併後的 args；序號、冪等鍵範圍由 outbox 處理 */
    mergeArgs(a: CommandRecord, b: CommandRecord): unknown;
}

/** 免費貨幣的連續收入：同幣別、同理由、同配表與規則版本時把數量相加 */
export const WALLET_EARN_COMPACT_RULE: CompactRule = {
    name: 'wallet.earn',
    canMerge(a, b) {
        const x = a.args as Record<string, unknown>;
        const y = b.args as Record<string, unknown>;
        return x?.currency === y?.currency && x?.reason === y?.reason
            && Number.isInteger(x?.amount) && Number.isInteger(y?.amount);
    },
    mergeArgs(a, b) {
        const x = a.args as Record<string, unknown>;
        const y = b.args as Record<string, unknown>;
        return { ...x, amount: (x.amount as number) + (y.amount as number) };
    },
};

export interface CommandOutboxOptions {
    /** 待送筆數超過這個數才嘗試合併；不會因此丟紀錄 */
    compactThreshold?: number;
    rules?: CompactRule[];
}

export const DEFAULT_COMPACT_THRESHOLD = 500;
/** 每批上傳上限（doc_spec_1614 POST /api/v1/commands 每批最多 200 筆） */
export const COMMAND_BATCH_MAX = 200;

function isRecord(raw: unknown): raw is CommandRecord {
    if (!raw || typeof raw !== 'object') return false;
    const r = raw as Record<string, unknown>;
    return Number.isInteger(r.seq) && (r.seq as number) > 0 && typeof r.name === 'string'
        && typeof r.idemKey === 'string' && typeof r.configVer === 'string' && Number.isInteger(r.ruleVer);
}

export class CommandOutbox {
    private _records: CommandRecord[] = [];
    private _ackedSeq = 0;
    private _sentSeq = 0;
    private readonly _threshold: number;
    private readonly _rules = new Map<string, CompactRule>();
    private readonly _listeners: Array<() => void> = [];

    public constructor(opts: CommandOutboxOptions = {}) {
        this._threshold = Math.max(1, Math.floor(opts.compactThreshold ?? DEFAULT_COMPACT_THRESHOLD));
        for (const rule of opts.rules ?? [WALLET_EARN_COMPACT_RULE]) this._rules.set(rule.name, rule);
    }

    public get size(): number {
        return this._records.length;
    }

    public get ackedSeq(): number {
        return this._ackedSeq;
    }

    /** 下一筆紀錄應接在這個序號之後（待送的最後一筆，或伺服器確認過的序號） */
    public get lastSeq(): number {
        return this._records.length > 0 ? this._records[this._records.length - 1].seq : this._ackedSeq;
    }

    /** 內容改變時通知（例：讓宿主排一次存檔） */
    public onChange(listener: () => void): void {
        this._listeners.push(listener);
    }

    /** 加一筆；序號必須遞增，重複的冪等鍵視為重送不再加 */
    public append(record: CommandRecord): void {
        if (!isRecord(record)) throw new Error('[CommandOutbox] 命令紀錄格式錯誤');
        if (record.seq <= this.lastSeq) throw new Error(`[CommandOutbox] 序號 ${record.seq} 不大於 ${this.lastSeq}`);
        if (this._records.some((r) => r.idemKey === record.idemKey)) return;
        this._records.push(JSON.parse(JSON.stringify(record)) as CommandRecord);
        if (this._records.length > this._threshold) this.compact();
        this._changed();
    }

    /** 取出待上傳的一批（序號由小到大，最多 limit 筆） */
    public peekBatch(limit = COMMAND_BATCH_MAX): CommandRecord[] {
        return this._records.slice(0, Math.max(0, Math.floor(limit))).map((r) => JSON.parse(JSON.stringify(r)) as CommandRecord);
    }

    /** 上傳前呼叫：這個序號（含）以前的紀錄伺服器可能已入帳，之後不再合併（避免重送時重複入帳） */
    public markSent(upToSeq: number): void {
        if (Number.isInteger(upToSeq) && upToSeq > this._sentSeq) this._sentSeq = upToSeq;
    }

    /** 伺服器確認到這個序號（含）為止；只往前，不倒退 */
    public ack(upToSeq: number): number {
        if (!Number.isInteger(upToSeq) || upToSeq <= this._ackedSeq) return 0;
        const before = this._records.length;
        this._records = this._records.filter((r) => r.seq > upToSeq);
        this._ackedSeq = upToSeq;
        this._changed();
        return before - this._records.length;
    }

    /**
     * 合併相鄰、同規則可合併、沒有亂數的紀錄。合併後保留最後一筆的序號與冪等鍵，
     * 並記下首筆序號、首筆冪等鍵與筆數（`merged`），伺服器重演時以整段為單位冪等。
     */
    public compact(): number {
        const out: CommandRecord[] = [];
        let merged = 0;
        for (const next of this._records) {
            const prev = out[out.length - 1];
            const rule = prev && prev.name === next.name ? this._rules.get(next.name) : undefined;
            if (prev && rule && prev.seq > this._sentSeq && !prev.seedRef && !next.seedRef && prev.configVer === next.configVer
                && prev.ruleVer === next.ruleVer && rule.canMerge(prev, next)) {
                out[out.length - 1] = {
                    ...next,
                    args: rule.mergeArgs(prev, next),
                    merged: {
                        fromSeq: prev.merged?.fromSeq ?? prev.seq,
                        firstIdemKey: prev.merged?.firstIdemKey ?? prev.idemKey,
                        count: (prev.merged?.count ?? 1) + (next.merged?.count ?? 1),
                    },
                };
                merged += 1;
            } else {
                out.push(next);
            }
        }
        this._records = out;
        return merged;
    }

    public serialize(): CommandOutboxData {
        return {
            v: 1, ackedSeq: this._ackedSeq, records: this._records.map((r) => JSON.parse(JSON.stringify(r)) as CommandRecord),
            ...(this._sentSeq > this._ackedSeq ? { sentSeq: this._sentSeq } : {}),
        };
    }

    /** 從存檔還原；格式不對的紀錄略過並回報筆數，不整份丟掉 */
    public restore(raw: unknown): { restored: number; dropped: number } {
        const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<CommandOutboxData>;
        const acked = Number.isInteger(data.ackedSeq) && (data.ackedSeq as number) > 0 ? (data.ackedSeq as number) : 0;
        const list = Array.isArray(data.records) ? data.records : [];
        const records = list.filter(isRecord).filter((r) => r.seq > acked).sort((a, b) => a.seq - b.seq);
        this._ackedSeq = acked;
        this._sentSeq = Number.isInteger(data.sentSeq) ? (data.sentSeq as number) : 0;
        this._records = records.map((r) => JSON.parse(JSON.stringify(r)) as CommandRecord);
        return { restored: records.length, dropped: list.length - records.length };
    }

    private _changed(): void {
        for (const listener of this._listeners.slice()) {
            try { listener(); } catch { /* 監聽者壞掉不影響 outbox */ }
        }
    }
}
