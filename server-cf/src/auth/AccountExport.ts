/**
 * 玩家資料匯出（SRV-12 doc_spec_1620 第 5 章），PROG-2-12340。
 *
 * - POST /api/v1/account/export：PlayerAuthority 收集 DO 與 D1 裡這位玩家的資料，壓縮寫 R2
 *   `export/<玩家>/<代碼>.json.gz`，回一次性下載路徑；代碼存在 KV，24 小時有效。
 * - GET /api/v1/account/export/download?t=<代碼>：不需權杖（給瀏覽器開），只能用一次。
 * - 每位玩家每 30 天一次（防轟炸，SRV-10）；太早回 E008 與可再要求的時間。
 * - 不匯出憑證：refresh token 雜湊、JWT、收據原文都不在匯出內容裡。
 * - 匯出檔每日 Cron 刪滿 1 天的；帳號刪除一併刪。
 *
 * Unity 對照：像 Unity Gaming Services 的玩家資料匯出，給玩家一份自己的存檔與交易紀錄。
 */
import type { Env } from '../env';

export const EXPORT_COOLDOWN_MS = 30 * 24 * 3_600_000;
export const EXPORT_LINK_TTL_MS = 24 * 3_600_000;
export const EXPORT_PREFIX = 'export/';
/** 匯出檔在 R2 保留天數（連結 24 小時，多留不到一天給清除排程） */
export const EXPORT_FILE_DAYS = 1;
export const EXPORT_VERSION = 1;
export const EXPORT_DOWNLOAD_ROUTE = '/api/v1/account/export/download';

export function exportDownloadPath(token: string): string {
    return `${EXPORT_DOWNLOAD_ROUTE}?t=${token}`;
}

export function exportFileKey(playerId: string, token: string): string {
    return `${EXPORT_PREFIX}${playerId}/${token}.json.gz`;
}

export function exportKvKey(token: string): string {
    return `export:${token}`;
}

export function newExportToken(): string {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

/** D1 裡這位玩家的資料（不含 refresh_tokens） */
export async function collectD1Export(db: D1Database, playerId: string): Promise<Record<string, unknown>> {
    const [account, devices, purchases, orders, anomalies] = await db.batch([
        db.prepare('SELECT player_id, status, deletion_requested_at, google_sub, apple_sub, web_sub, linked_at, created_at, last_seen_at FROM accounts WHERE player_id = ?').bind(playerId),
        db.prepare('SELECT device_id, platform, first_seen_at, last_seen_at FROM devices WHERE player_id = ? ORDER BY first_seen_at').bind(playerId),
        db.prepare('SELECT provider, receipt_id, product_id, state, amount_twd, invoice_no, created_at, updated_at FROM purchase_ledger WHERE player_id = ? ORDER BY created_at').bind(playerId),
        db.prepare('SELECT order_no, product_id, amount_twd, provider, status, created_at, paid_at, granted_at, refunded_at FROM orders WHERE player_id = ? ORDER BY created_at').bind(playerId),
        db.prepare('SELECT code, detail_json, created_at FROM anomaly_log WHERE player_id = ? ORDER BY created_at').bind(playerId),
    ]);
    return {
        account: account.results[0] ?? null,
        devices: devices.results,
        purchases: purchases.results,
        orders: orders.results,
        anomalies: anomalies.results,
    };
}

/** 一次性下載：代碼不對、過期或已用過回 404 */
export async function handleExportDownload(env: Env, token: string | null, now: number): Promise<Response> {
    const notFound = () => new Response(JSON.stringify({ ok: false, errorCode: 'E001', message: '下載連結無效或已過期' }), { status: 404, headers: { 'content-type': 'application/json' } });
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return notFound();
    const entry = await env.HOT.get<{ key: string; expiresAt: number }>(exportKvKey(token), { type: 'json' });
    if (!entry || typeof entry.key !== 'string' || !(entry.expiresAt > now)) return notFound();
    await env.HOT.delete(exportKvKey(token));
    const obj = await env.CONTENT.get(entry.key);
    if (!obj) return notFound();
    return new Response(obj.body.pipeThrough(new DecompressionStream('gzip')), {
        status: 200,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': 'attachment; filename="3klife-player-data.json"',
            'cache-control': 'no-store',
        },
    });
}
