/**
 * SqlWalletPort：把 PlayerAuthority 的 SQLite `wallet`／`wallet_ledger` 接成命令處理器用的 WalletAuthority
 * （doc_spec_1615 SRV-07 第 2.2 節、doc_spec_1619 SRV-11 第 2 章；PROG-2-11668）。
 *
 * 規則：每一次改餘額都在同一個 SQL 交易裡寫一筆帳本（含 balance_after），所以餘額永遠能由帳本推回
 * （TC-SRV-DR-01）。這裡是唯一會寫 `wallet` 表的程式碼。
 *
 * Unity 對照：像一個只能透過 `Apply(LedgerEntry)` 改數字的 WalletRepository，沒有公開的 setter。
 */
import type { WalletAuthority } from '../../../../assets/scripts/core/api/localserver/WalletCommands';

export interface LedgerRef {
    reason: string;
    refKind: 'cmd' | 'order' | 'receipt' | 'refund' | 'rebuild';
    refId: string;
}

export type LedgerRow = {
    id: number;
    currency: string;
    delta: number;
    balance_after: number;
    reason: string;
    ref_kind: string | null;
    ref_id: string | null;
    created_at: number;
};

type Sql = DurableObjectStorage['sql'];

export class SqlWalletPort implements WalletAuthority {
    /** 目前這筆請求的帳本參照；PlayerAuthority 在執行命令前設定 */
    ref: LedgerRef = { reason: 'unknown', refKind: 'cmd', refId: '' };

    constructor(
        private readonly sql: Sql,
        private readonly transaction: <T>(fn: () => T) => T,
        private readonly now: () => number,
    ) {}

    balance(currency: string): number {
        const row = this.sql.exec<{ balance: number }>('SELECT balance FROM wallet WHERE currency = ?', currency).toArray()[0];
        return row ? Number(row.balance) : 0;
    }

    snapshot(): Record<string, number> {
        const out: Record<string, number> = {};
        for (const row of this.sql.exec<{ currency: string; balance: number }>('SELECT currency, balance FROM wallet').toArray()) {
            out[row.currency] = Number(row.balance);
        }
        return out;
    }

    spend(currency: string, amount: number): boolean {
        if (!Number.isInteger(amount) || amount <= 0) return false;
        if (this.balance(currency) < amount) return false;
        this.apply(currency, -amount, this.ref);
        return true;
    }

    credit(currency: string, amount: number): void {
        if (!Number.isInteger(amount) || amount <= 0) return;
        this.apply(currency, amount, this.ref);
    }

    /** 加減餘額並寫帳本；回傳新餘額。帳本與餘額在同一個交易裡 */
    apply(currency: string, delta: number, ref: LedgerRef): number {
        return this.transaction(() => {
            const now = this.now();
            const after = this.balance(currency) + delta;
            this.sql.exec(
                'INSERT INTO wallet (currency, balance, updated_at) VALUES (?, ?, ?) ON CONFLICT(currency) DO UPDATE SET balance = excluded.balance, updated_at = excluded.updated_at',
                currency, after, now,
            );
            this.sql.exec(
                'INSERT INTO wallet_ledger (currency, delta, balance_after, reason, ref_kind, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                currency, delta, after, ref.reason, ref.refKind, ref.refId, now,
            );
            return after;
        });
    }

    /** 某筆訂單或收據是否已入帳（ref_kind＋ref_id 唯一） */
    hasRef(refKind: string, refId: string): boolean {
        return this.sql.exec('SELECT 1 FROM wallet_ledger WHERE ref_kind = ? AND ref_id = ? LIMIT 1', refKind, refId).toArray().length > 0;
    }

    /** 依帳本從頭加總每個幣別（SRV-11 第 2.1 節第 2 步） */
    ledgerTotals(): Record<string, number> {
        const out: Record<string, number> = {};
        for (const row of this.sql.exec<{ currency: string; total: number }>('SELECT currency, SUM(delta) AS total FROM wallet_ledger GROUP BY currency').toArray()) {
            out[row.currency] = Number(row.total);
        }
        return out;
    }

    /** 把餘額改成帳本加總（重建用；差額另由呼叫端寫 anomaly_log） */
    resetToLedger(): Record<string, { before: number; after: number }> {
        return this.transaction(() => {
            const before = this.snapshot();
            const totals = this.ledgerTotals();
            const diff: Record<string, { before: number; after: number }> = {};
            const now = this.now();
            for (const currency of new Set([...Object.keys(before), ...Object.keys(totals)])) {
                const b = before[currency] ?? 0;
                const a = totals[currency] ?? 0;
                if (b === a) continue;
                diff[currency] = { before: b, after: a };
                this.sql.exec(
                    'INSERT INTO wallet (currency, balance, updated_at) VALUES (?, ?, ?) ON CONFLICT(currency) DO UPDATE SET balance = excluded.balance, updated_at = excluded.updated_at',
                    currency, a, now,
                );
            }
            return diff;
        });
    }

    ledger(): LedgerRow[] {
        return this.sql.exec<LedgerRow>('SELECT * FROM wallet_ledger ORDER BY id').toArray() as unknown as LedgerRow[];
    }
}
