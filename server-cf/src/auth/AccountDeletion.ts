/**
 * 帳號刪除（SRV-12 doc_spec_1620 第 4 章，PROG-2-12291）。
 *
 * 1. 申請：`POST /api/v1/account/delete`。已綁定帳號要帶 credential 重新驗證是本人；設 deletion_requested_at、撤銷所有更新權杖。
 * 2. 冷靜期 7 天（Q-SRV-122 建議值）：登入回 E796；同一裝置呼叫 `/api/v1/auth/restore` 取消（AuthService.restore）。
 * 3. 到期：每日 Cron 呼叫 purgeDueAccounts，刪 DO 全部資料、D1 個資列、R2 快照；交易紀錄改成刪除代號保留（稅務保存）；
 *    寫一筆不含個資的刪除證明（anomaly_log，player_id＝刪除代號，code E797）。
 * Apple 登入要撤銷 Apple token：第一階段沒有 Apple 登入（identity.ts），等 Apple 上線時補。
 *
 * Unity 對照：像 PlayFab 的 DeletePlayer，但多一段可反悔的等待期。
 */
import { doBackupKeysForPlayer } from '../retention/DoBackup';
import type { AccessClaims } from '../../../assets/scripts/shared/api/ServerProtocol';
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import { dialogueLinesKvKey } from '../dialogue/DialogueGateway';
import type { Env } from '../env';
import type { IdentityVerifier } from './identity';
import { sha256Hex } from './tokens';

export const DELETION_COOLDOWN_MS = 7 * 24 * 3_600_000;
/** 每次 Cron 最多清幾個帳號（避免單次執行太久；沒清完的下次再清） */
export const PURGE_BATCH_MAX = 50;

/** 不可逆的刪除代號：玩家 id 本身是隨機值，雜湊後無法回推 */
export async function deletionCodeOf(playerId: string): Promise<string> {
    return `deleted:${(await sha256Hex(`acct-del:${playerId}`)).slice(0, 32)}`;
}

export type DeletionOutcome =
    | { ok: true; result: { deletionRequestedAt: number; purgeAt: number } }
    | { ok: false; err: ApiErrorDef; message: string };

export async function requestDeletion(db: D1Database, identity: IdentityVerifier, claims: AccessClaims, body: unknown, now: number): Promise<DeletionOutcome> {
    const account = await db
        .prepare('SELECT status, deletion_requested_at, google_sub, apple_sub, web_sub FROM accounts WHERE player_id = ?')
        .bind(claims.sub)
        .first<{ status: string; deletion_requested_at: number | null; google_sub: string | null; apple_sub: string | null; web_sub: string | null }>();
    if (!account || account.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
    if (account.deletion_requested_at !== null) {
        const at = account.deletion_requested_at;
        return { ok: true, result: { deletionRequestedAt: at, purgeAt: at + DELETION_COOLDOWN_MS } };
    }
    if (account.google_sub || account.apple_sub || account.web_sub) {
        // 已綁定帳號：重新登入一次確認是本人（第一階段只有 Google）
        const credential = (body as { credential?: unknown })?.credential;
        const reauth = { ok: false as const, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '請重新登入確認是本人' };
        if (typeof credential !== 'string' || !credential || !account.google_sub) return reauth;
        const verified = await identity.verify('google', credential, now);
        if (!verified.ok || `google:${verified.subject}` !== account.google_sub) return reauth;
    }
    await db.batch([
        db.prepare('UPDATE accounts SET deletion_requested_at = ? WHERE player_id = ? AND deletion_requested_at IS NULL').bind(now, claims.sub),
        db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE player_id = ? AND revoked_at IS NULL').bind(now, claims.sub),
    ]);
    return { ok: true, result: { deletionRequestedAt: now, purgeAt: now + DELETION_COOLDOWN_MS } };
}

/** 每日 Cron：冷靜期滿的帳號真正刪除；回傳處理數 */
export async function purgeDueAccounts(env: Env, now: number, limit = PURGE_BATCH_MAX): Promise<{ purged: number }> {
    const due = await env.DB
        .prepare("SELECT player_id FROM accounts WHERE status <> 'deleted' AND deletion_requested_at IS NOT NULL AND deletion_requested_at <= ? ORDER BY deletion_requested_at LIMIT ?")
        .bind(now - DELETION_COOLDOWN_MS, limit)
        .all<{ player_id: string }>();
    let purged = 0;
    for (const { player_id: pid } of due.results ?? []) {
        await purgeAccount(env, pid, now);
        purged += 1;
    }
    return { purged };
}

async function purgeAccount(env: Env, pid: string, now: number): Promise<void> {
    // 1. DO：全部資料（存檔、命令紀錄、錢包、個人台詞、記憶）；排行榜列也由 DO 刪（只有 PlayerAuthority 寫 leaderboard）
    await env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pid)).purgeAll(pid);
    // 2. R2：快照備份、命令封存、匯出檔與 DO 冷備份
    for (const prefix of [`backup/save/${pid}/`, `archive/cmd/${pid}/`, `export/${pid}/`]) {
        let cursor: string | undefined;
        do {
            const list = await env.CONTENT.list({ prefix, cursor });
            if (list.objects.length > 0) await env.CONTENT.delete(list.objects.map(o => o.key));
            cursor = list.truncated ? list.cursor : undefined;
        } while (cursor);
    }
    // DO 冷備份（SRV-11 第 3 章）：路徑依日期分，直接刪最近 91 天可能的路徑
    await env.CONTENT.delete(doBackupKeysForPlayer(pid, now));
    // 3. KV：只給本人的台詞
    const privateLines = await env.DB.prepare("SELECT key_hash FROM dialogue_index WHERE owner_player = ? AND status = 'private'").bind(pid).all<{ key_hash: string }>();
    for (const { key_hash } of privateLines.results ?? []) await env.HOT.delete(dialogueLinesKvKey(key_hash));
    // 4. D1：一次交易完成；交易紀錄改刪除代號保留
    const code = await deletionCodeOf(pid);
    const db = env.DB;
    await db.batch([
        db.prepare('DELETE FROM devices WHERE player_id = ?').bind(pid),
        db.prepare('DELETE FROM refresh_tokens WHERE player_id = ?').bind(pid),
        db.prepare('DELETE FROM anomaly_log WHERE player_id = ?').bind(pid),
        db.prepare('DELETE FROM leaderboard_snapshot WHERE player_id = ?').bind(pid),
        db.prepare("DELETE FROM dialogue_index WHERE owner_player = ? AND status = 'private'").bind(pid),
        db.prepare('UPDATE dialogue_index SET owner_player = NULL WHERE owner_player = ?').bind(pid),
        db.prepare('UPDATE purchase_ledger SET player_id = ? WHERE player_id = ?').bind(code, pid),
        db.prepare('UPDATE orders SET player_id = ? WHERE player_id = ?').bind(code, pid),
        db.prepare('DELETE FROM accounts WHERE player_id = ?').bind(pid),
        db.prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
            .bind(code, API_ERRORS.ACCOUNT_DELETED.code, JSON.stringify({ kind: 'account-deleted', deletedAt: now }), now),
    ]);
}
