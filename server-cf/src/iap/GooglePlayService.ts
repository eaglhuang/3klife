/**
 * Google Play 內購：驗證、兩段式發貨、consume、Voided Purchases 扣回（SRV-02 第 6、6.1 章；PROG-2-11673）。
 *
 * 流程：查價目表（E723）→ 收據雜湊當帳本主鍵（別人用過 E721）→ 問 Google（未完成付款 E722、無效 E720）
 *      → D1 帳本 granted_pending → DO grant（冪等鍵＝收據雜湊）→ 帳本 granted → consume。
 * Cron：補發卡住的 granted_pending、補 consume、查 Voided Purchases 扣回。
 *
 * Unity 對照：像 IStoreListener.ProcessPurchase 回 Pending，伺服器確認入帳後才 ConfirmPendingPurchase（這裡是 consume）。
 */
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import type { GrantOrder, IapVerifyResponse } from '../../../assets/scripts/shared/api/ServerProtocol';
import type { Env } from '../env';
import { safeLog } from '../log/redact';
import type { GooglePlayApi } from './GooglePlayApi';

/** 發貨後 3 天內要 consume，否則 Google 自動退款（SRV-02 第 6 章） */
export const CONSUME_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
/** 卡在 granted_pending 超過 5 分鐘才補發；重試 5 次仍失敗寫告警（SRV-02 第 6.1 節第 4 步） */
export const REGRANT_AFTER_MS = 5 * 60 * 1000;
export const REGRANT_ALERT_AFTER = 5;
/** Voided Purchases 查詢起點存在 KV；第一次往回查 30 天（Google 上限） */
export const VOIDED_CURSOR_KEY = 'iap:google:voided-since';
const VOIDED_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

export type VerifyOutcome = { ok: true; result: IapVerifyResponse } | { ok: false; err: ApiErrorDef; message: string };

interface LedgerRow {
    receipt_id: string;
    player_id: string;
    product_id: string;
    state: string;
    retry_count: number;
    created_at: number;
    consumed_at: number | null;
}

interface ProductRow {
    product_id: string;
    grant_json: string;
    google_sku: string | null;
    active: number;
}

export async function sha256Hex(text: string): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}

/** 購買時帶給 Google 的 obfuscatedAccountId：玩家 id 的 SHA-256（SRV-02 第 6 章），客戶端由伺服器提供，不自己算 */
export function obfuscatedAccountIdOf(playerId: string): Promise<string> {
    return sha256Hex(`3klife:${playerId}`);
}

function parseGrant(raw: string): Record<string, number> {
    try {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        return Object.fromEntries(Object.entries(obj).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] > 0));
    } catch {
        return {};
    }
}

function fail(err: ApiErrorDef, message: string): VerifyOutcome {
    return { ok: false, err, message };
}

export class GooglePlayService {
    constructor(
        private readonly env: Env,
        private readonly api: GooglePlayApi,
    ) {}

    private authority(playerId: string) {
        return this.env.PLAYER_AUTHORITY.get(this.env.PLAYER_AUTHORITY.idFromName(playerId));
    }

    private async product(productId: string): Promise<ProductRow | null> {
        return this.env.DB.prepare('SELECT product_id, grant_json, google_sku, active FROM products WHERE product_id = ?').bind(productId).first<ProductRow>();
    }

    private async ledger(receiptId: string): Promise<LedgerRow | null> {
        return this.env.DB.prepare("SELECT receipt_id, player_id, product_id, state, retry_count, created_at, consumed_at FROM purchase_ledger WHERE provider = 'google' AND receipt_id = ?")
            .bind(receiptId).first<LedgerRow>();
    }

    /** POST /api/v1/iap/google/verify */
    async verify(playerId: string, body: Record<string, unknown>, now: number): Promise<VerifyOutcome> {
        const productId = typeof body.productId === 'string' ? body.productId : '';
        const token = typeof body.purchaseToken === 'string' ? body.purchaseToken : '';
        if (!productId || !token || token.length > 4096) return fail(API_ERRORS.INVALID_SCHEMA, '需要 productId 與 purchaseToken');
        if ('amount' in body || 'price' in body || 'grant' in body) return fail(API_ERRORS.FORBIDDEN_FIELD, '金額與發貨內容由伺服器決定');

        const product = await this.product(productId);
        if (!product || product.active !== 1 || !product.google_sku) return fail(API_ERRORS.PRODUCT_UNKNOWN, `價目表沒有 ${productId}`);
        const grant = parseGrant(product.grant_json);
        if (Object.keys(grant).length === 0) return fail(API_ERRORS.PRODUCT_UNKNOWN, `${productId} 沒有發貨內容`);

        // 收據原文不進資料庫與日誌，只存雜湊
        const receiptId = await sha256Hex(token);
        const existing = await this.ledger(receiptId);
        if (existing && (existing.player_id !== playerId || existing.product_id !== productId)) {
            return fail(API_ERRORS.RECEIPT_ALREADY_USED, '這張收據已經兌換過');
        }
        if (existing && existing.state !== 'granted_pending') {
            if (existing.state !== 'granted') return fail(API_ERRORS.RECEIPT_INVALID, '這張收據已退款或作廢');
            // 同一位玩家重送：回原結果（SRV-06 第 5.7 節），順便補 consume
            const info = await this.authority(playerId).walletInfo();
            if (existing.consumed_at === null) await this.consume(product.google_sku, token, receiptId, now);
            return { ok: true, result: { granted: true, balance: info.balance, ledgerId: `google:${receiptId}` } };
        }

        if (!existing) {
            const purchase = await this.api.getProduct(product.google_sku, token);
            if (!purchase) return fail(API_ERRORS.RECEIPT_INVALID, 'Google 查不到這張收據');
            if (purchase.purchaseState === 2) return fail(API_ERRORS.RECEIPT_PENDING, '付款尚未完成');
            if (purchase.purchaseState !== 0) return fail(API_ERRORS.RECEIPT_INVALID, '這筆購買已取消');
            if (purchase.obfuscatedExternalAccountId && purchase.obfuscatedExternalAccountId !== (await obfuscatedAccountIdOf(playerId))) {
                await this.anomaly(playerId, 'E720', { reason: 'account-mismatch', receiptId }, now);
                return fail(API_ERRORS.RECEIPT_INVALID, '收據不屬於這個帳號');
            }
            // 第 1 步：先記帳。撞到唯一鍵代表同時有另一個請求，重讀後依狀態處理
            const inserted = await this.env.DB.prepare(
                "INSERT INTO purchase_ledger (provider, receipt_id, player_id, product_id, state, created_at, updated_at) VALUES ('google', ?, ?, ?, 'granted_pending', ?, ?) ON CONFLICT(provider, receipt_id) DO NOTHING",
            ).bind(receiptId, playerId, productId, now, now).run();
            if (inserted.meta.changes === 0) {
                const again = await this.ledger(receiptId);
                if (!again || again.player_id !== playerId) return fail(API_ERRORS.RECEIPT_ALREADY_USED, '這張收據已經兌換過');
            }
        }

        // 第 2、3 步：DO 發貨（冪等），成功才標 granted
        const granted = await this.grant(playerId, productId, receiptId, grant, now);
        if (!granted) return fail(API_ERRORS.MAINTENANCE, '發貨暫時失敗，稍後會自動補發');
        await this.consume(product.google_sku, token, receiptId, now);
        return { ok: true, result: { granted: true, balance: granted.balance, ledgerId: `google:${receiptId}` } };
    }

    private async grant(playerId: string, productId: string, receiptId: string, grant: Record<string, number>, now: number): Promise<{ balance: Record<string, number> } | null> {
        const order: GrantOrder = { source: 'google', refKind: 'receipt', refId: receiptId, productId, grant };
        try {
            const res = await this.authority(playerId).grant(order);
            await this.env.DB.prepare("UPDATE purchase_ledger SET state = 'granted', a_rev = ?, updated_at = ? WHERE provider = 'google' AND receipt_id = ? AND state = 'granted_pending'")
                .bind(res.aRev, now, receiptId).run();
            return { balance: res.balance };
        } catch (error) {
            safeLog('warn', 'iap.grant_failed', { provider: 'google', error });
            await this.env.DB.prepare("UPDATE purchase_ledger SET retry_count = retry_count + 1, updated_at = ? WHERE provider = 'google' AND receipt_id = ?").bind(now, receiptId).run();
            return null;
        }
    }

    private async consume(sku: string, token: string, receiptId: string, now: number): Promise<boolean> {
        let done = false;
        try {
            done = await this.api.consume(sku, token);
        } catch (error) {
            safeLog('warn', 'iap.consume_failed', { provider: 'google', error });
        }
        if (done) {
            await this.env.DB.prepare("UPDATE purchase_ledger SET consumed_at = ? WHERE provider = 'google' AND receipt_id = ?").bind(now, receiptId).run();
        }
        return done;
    }

    private async anomaly(playerId: string, code: string, detail: unknown, now: number): Promise<void> {
        await this.env.DB.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)').bind(playerId, code, JSON.stringify(detail), now).run();
    }

    // ── Cron（SRV-02 第 6.1 節第 4、6 步） ──

    /**
     * 補發卡住的 granted_pending。收據原文不存，所以補 consume 要靠下一次客戶端重送（客戶端在
     * consume 前會一直重送同一張收據）；這裡只負責讓玩家拿到東西。
     */
    async regrantPending(now: number): Promise<{ regranted: number; alerts: number }> {
        const rows = (await this.env.DB.prepare(
            "SELECT l.receipt_id, l.player_id, l.product_id, l.retry_count, p.grant_json FROM purchase_ledger l JOIN products p ON p.product_id = l.product_id WHERE l.provider = 'google' AND l.state = 'granted_pending' AND l.updated_at <= ? LIMIT 100",
        ).bind(now - REGRANT_AFTER_MS).all<{ receipt_id: string; player_id: string; product_id: string; retry_count: number; grant_json: string }>()).results;
        let regranted = 0;
        let alerts = 0;
        for (const row of rows) {
            if (await this.grant(row.player_id, row.product_id, row.receipt_id, parseGrant(row.grant_json), now)) {
                regranted += 1;
            } else if (row.retry_count + 1 >= REGRANT_ALERT_AFTER) {
                alerts += 1;
                safeLog('error', 'iap.regrant_alert', { provider: 'google', retries: row.retry_count + 1 });
                await this.anomaly(row.player_id, 'regrant_failed', { provider: 'google', receiptId: row.receipt_id, retries: row.retry_count + 1 }, now);
            }
        }
        return { regranted, alerts };
    }

    /** Voided Purchases：作廢的收據 refund_pending → DO 扣回 → refunded（TC-SRV-PAY-13） */
    async reclaimVoided(now: number): Promise<{ reclaimed: number; locked: number }> {
        const raw = await this.env.HOT.get(VOIDED_CURSOR_KEY);
        const since = raw && Number.isFinite(Number(raw)) ? Number(raw) : now - VOIDED_LOOKBACK_MS;
        const voided = await this.api.listVoided(since);
        let reclaimed = 0;
        let locked = 0;
        let cursor = since;
        for (const v of voided) {
            cursor = Math.max(cursor, v.voidedTimeMillis);
            const receiptId = await sha256Hex(v.purchaseToken);
            const row = await this.ledger(receiptId);
            if (!row || row.state === 'refunded') continue;
            await this.env.DB.prepare("UPDATE purchase_ledger SET state = 'refund_pending', updated_at = ? WHERE provider = 'google' AND receipt_id = ?").bind(now, receiptId).run();
            const product = await this.product(row.product_id);
            const res = await this.authority(row.player_id).reclaim({
                source: 'google', refKind: 'receipt', refId: receiptId, productId: row.product_id, grant: product ? parseGrant(product.grant_json) : {},
            });
            await this.env.DB.prepare("UPDATE purchase_ledger SET state = 'refunded', updated_at = ? WHERE provider = 'google' AND receipt_id = ?").bind(now, receiptId).run();
            if (res.reclaimed) reclaimed += 1;
            if (res.locked) {
                locked += 1;
                await this.anomaly(row.player_id, 'E726', { provider: 'google', receiptId, balance: res.balance }, now);
            }
        }
        await this.env.HOT.put(VOIDED_CURSOR_KEY, String(cursor));
        return { reclaimed, locked };
    }
}
