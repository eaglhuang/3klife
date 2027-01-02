/**
 * 訪客帳號、權杖換發與帳號綁定（doc_spec_1614 SRV-06 第 5.1、5.1.1 節，PROG-2-11666）。
 * 資料在 D1：accounts、devices、refresh_tokens、anomaly_log（doc_spec_1615 SRV-07 第 3 章）。
 *
 * Unity 對照：像 PlayFab 的 LoginWithCustomID——同一台裝置 id 永遠回同一個帳號；
 * 更新權杖每用一次就換新的，舊的被再用代表被盜，整個帳號的更新權杖作廢。
 */
import type { AccessClaims, LinkRequest, ServerPlatform, TokenPair } from '../../../assets/scripts/shared/api/ServerProtocol';
import { API_ERRORS, type ApiErrorDef } from '../../../assets/scripts/shared/api/ApiErrors';
import { ACCESS_TTL_MS, signAccessToken, type SigningKey } from './jwt';
import { REFRESH_TTL_MS, isValidDeviceId, newPlayerId, randomToken, sha256Hex } from './tokens';
import type { IdentityVerifier } from './identity';
import type { TurnstileVerifier } from './turnstile';
import { DELETION_COOLDOWN_MS } from './AccountDeletion';

export type AuthOutcome =
    | { ok: true; pair: TokenPair; platform: ServerPlatform }
    | { ok: false; err: ApiErrorDef; message: string };

const PLATFORMS: readonly ServerPlatform[] = ['web', 'android', 'ios'];

function bad(message: string): AuthOutcome {
    return { ok: false, err: API_ERRORS.INVALID_SCHEMA, message };
}

interface AccountRow {
    player_id: string;
    status: string;
    deletion_requested_at?: number | null;
    google_sub: string | null;
    apple_sub: string | null;
    web_sub: string | null;
}

function pendingDeletion(): AuthOutcome {
    return { ok: false, err: API_ERRORS.ACCOUNT_DELETION_PENDING, message: '帳號在刪除冷靜期，可在 7 天內取消' };
}

function linkedOf(row: AccountRow): 0 | 1 {
    return row.google_sub || row.apple_sub || row.web_sub ? 1 : 0;
}

export class AuthService {
    constructor(
        private readonly db: D1Database,
        private readonly key: SigningKey,
        private readonly identity: IdentityVerifier,
    ) {}

    /**
     * POST /api/v1/auth/guest：同一個 deviceId 回原帳號，不開新帳號。
     * 人機驗證（PROG-2-12345，Q-SRV-101）：傳入 turnstile 時（TURNSTILE_ENABLED 開啟），只有 Web 平台「建立新帳號」要驗；
     * 沒帶或沒通過 → E798，siteverify 連不上或沒設密鑰 → E104；android／ios 與既有裝置不驗。
     */
    async guest(body: unknown, now: number, gate: { turnstile?: TurnstileVerifier; remoteIp?: string } = {}): Promise<AuthOutcome> {
        const b = body as Partial<{ v: number; deviceId: string; platform: ServerPlatform; clientVersion: string; turnstileToken: string }>;
        if (typeof b?.v !== 'number' || !isValidDeviceId(b.deviceId) || !PLATFORMS.includes(b.platform as ServerPlatform)) {
            return bad('auth/guest 需要 v、deviceId、platform');
        }
        const deviceId = b.deviceId;
        const platform = b.platform as ServerPlatform;
        const existing = await this.db
            .prepare(
                'SELECT a.player_id, a.status, a.deletion_requested_at, a.google_sub, a.apple_sub, a.web_sub FROM devices d JOIN accounts a ON a.player_id = d.player_id WHERE d.device_id = ?',
            )
            .bind(deviceId)
            .first<AccountRow>();
        let account: AccountRow;
        if (existing) {
            if (existing.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
            if (existing.deletion_requested_at != null) return pendingDeletion();
            account = existing;
            await this.db.batch([
                this.db.prepare('UPDATE accounts SET last_seen_at = ? WHERE player_id = ?').bind(now, account.player_id),
                this.db.prepare('UPDATE devices SET last_seen_at = ? WHERE device_id = ?').bind(now, deviceId),
            ]);
        } else {
            if (gate.turnstile && platform === 'web') {
                const token = typeof b.turnstileToken === 'string' ? b.turnstileToken : '';
                if (!token) return { ok: false, err: API_ERRORS.AUTH_CHALLENGE_FAILED, message: '請先完成人機驗證' };
                const checked = await gate.turnstile.verify(token, gate.remoteIp);
                if (!checked.ok) {
                    return checked.unavailable
                        ? { ok: false, err: API_ERRORS.MAINTENANCE, message: '人機驗證暫時無法使用，請稍後再試' }
                        : { ok: false, err: API_ERRORS.AUTH_CHALLENGE_FAILED, message: '人機驗證沒有通過，請重試' };
                }
            }
            const playerId = newPlayerId(now);
            await this.db.batch([
                this.db.prepare('INSERT INTO accounts (player_id, status, created_at, last_seen_at) VALUES (?, ?, ?, ?)').bind(playerId, 'active', now, now),
                this.db
                    .prepare('INSERT INTO devices (device_id, player_id, platform, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
                    .bind(deviceId, playerId, platform, now, now),
            ]);
            account = { player_id: playerId, status: 'active', google_sub: null, apple_sub: null, web_sub: null };
        }
        const { pair } = await this.issue(account.player_id, deviceId, linkedOf(account), now);
        return { ok: true, pair, platform };
    }

    /**
     * POST /api/v1/auth/refresh：輪替。已作廢的權杖被再用 → E792，該帳號所有更新權杖作廢並寫異常紀錄（TC-SRV-AUTH-04）。
     * Web 的更新權杖由呼叫端從 HttpOnly cookie 取出傳進來。
     */
    async refresh(refreshToken: string | undefined, deviceId: unknown, now: number): Promise<AuthOutcome> {
        if (!refreshToken || !isValidDeviceId(deviceId)) return { ok: false, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '更新權杖無效' };
        const hash = await sha256Hex(refreshToken);
        const row = await this.db
            .prepare('SELECT token_hash, player_id, device_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?')
            .bind(hash)
            .first<{ token_hash: string; player_id: string; device_id: string; expires_at: number; revoked_at: number | null }>();
        if (!row || row.device_id !== deviceId) return { ok: false, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '更新權杖無效' };
        // 申請刪除會撤銷權杖；這不是被盜，先回 E796（SRV-12 第 4.1 節）
        const pending = await this.loadAccount(row.player_id);
        if (pending?.deletion_requested_at != null && pending.status !== 'deleted') return pendingDeletion();
        if (row.revoked_at !== null) return this.reuseDetected(row.player_id, row.device_id, now);
        if (now >= row.expires_at) return { ok: false, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '更新權杖已過期，請重新登入' };
        const account = await this.loadAccount(row.player_id);
        if (!account || account.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
        const next = randomToken();
        const nextHash = await sha256Hex(next);
        const rotated = await this.db
            .prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE token_hash = ? AND revoked_at IS NULL')
            .bind(now, nextHash, hash)
            .run();
        // 兩個請求同時拿同一把舊權杖：只有一個能輪替成功，另一個視同重複使用
        if (!rotated.meta.changes) return this.reuseDetected(row.player_id, row.device_id, now);
        const { pair } = await this.issue(account.player_id, row.device_id, linkedOf(account), now, { token: next, hash: nextHash });
        const device = await this.db.prepare('SELECT platform FROM devices WHERE device_id = ?').bind(row.device_id).first<{ platform: ServerPlatform }>();
        return { ok: true, pair, platform: device?.platform ?? 'android' };
    }

    /** POST /api/v1/auth/link：綁定已屬他人的身分 → E793（TC-SRV-AUTH-07）；成功回新的權杖組（lnk:1） */
    async link(claims: AccessClaims, body: unknown, now: number): Promise<AuthOutcome> {
        const b = body as Partial<LinkRequest>;
        if (typeof b?.v !== 'number' || typeof b.credential !== 'string' || !b.credential || !PLATFORMS.includes(b.platform as ServerPlatform)) {
            return bad('auth/link 需要 v、provider、credential、platform');
        }
        if (b.provider !== 'google') return bad('第一階段只開放 Google 綁定');
        const verified = await this.identity.verify(b.provider, b.credential, now);
        if (!verified.ok) return { ok: false, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '身分憑證無效' };
        const subject = `google:${verified.subject}`;
        const owner = await this.db.prepare('SELECT player_id FROM accounts WHERE google_sub = ?').bind(subject).first<{ player_id: string }>();
        if (owner && owner.player_id !== claims.sub) {
            return { ok: false, err: API_ERRORS.AUTH_LINK_CONFLICT, message: '這個 Google 帳號已綁定其他玩家' };
        }
        const account = await this.loadAccount(claims.sub);
        if (!account || account.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
        if (account.google_sub && account.google_sub !== subject) {
            return { ok: false, err: API_ERRORS.AUTH_LINK_CONFLICT, message: '這個帳號已綁定其他 Google 帳號' };
        }
        if (!owner) {
            try {
                await this.db
                    .prepare('UPDATE accounts SET google_sub = ?, linked_at = COALESCE(linked_at, ?) WHERE player_id = ?')
                    .bind(subject, now, claims.sub)
                    .run();
            } catch (e) {
                if (String(e).includes('UNIQUE')) return { ok: false, err: API_ERRORS.AUTH_LINK_CONFLICT, message: '這個 Google 帳號已綁定其他玩家' };
                throw e;
            }
        }
        const issued = await this.issue(claims.sub, claims.did, 1, now);
        // 這台裝置舊的更新權杖接到新的那把，之後再被用就是重複使用
        await this.db
            .prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE player_id = ? AND device_id = ? AND revoked_at IS NULL AND token_hash <> ?')
            .bind(now, issued.refreshHash, claims.sub, claims.did, issued.refreshHash)
            .run();
        return { ok: true, pair: issued.pair, platform: b.platform as ServerPlatform };
    }

    /**
     * POST /api/v1/auth/signin：新手機用已綁定的 Google 身分登入（帳號找回第 1 步，總PM 2027-01-02）。
     * 身分沒綁過回 E795；這台裝置原本接的是別的帳號（例：新手機先玩了訪客）就改接到綁定的帳號。
     */
    async signin(body: unknown, now: number): Promise<AuthOutcome> {
        const b = body as Partial<{ v: number; provider: string; credential: string; deviceId: string; platform: ServerPlatform }>;
        if (typeof b?.v !== 'number' || typeof b.credential !== 'string' || !b.credential || !isValidDeviceId(b.deviceId) || !PLATFORMS.includes(b.platform as ServerPlatform)) {
            return bad('auth/signin 需要 v、provider、credential、deviceId、platform');
        }
        if (b.provider !== 'google') return bad('第一階段只開放 Google 登入');
        const verified = await this.identity.verify(b.provider, b.credential, now);
        if (!verified.ok) return { ok: false, err: API_ERRORS.AUTH_TOKEN_INVALID, message: '身分憑證無效' };
        const account = await this.db
            .prepare('SELECT player_id, status, deletion_requested_at, google_sub, apple_sub, web_sub FROM accounts WHERE google_sub = ?')
            .bind(`google:${verified.subject}`)
            .first<AccountRow>();
        if (!account) return { ok: false, err: API_ERRORS.AUTH_LINK_REQUIRED, message: '這個 Google 帳號還沒綁定遊戲帳號' };
        if (account.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
        if (account.deletion_requested_at != null) return pendingDeletion();
        const deviceId = b.deviceId as string;
        await this.db
            .prepare('INSERT INTO devices (device_id, player_id, platform, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET player_id = excluded.player_id, platform = excluded.platform, last_seen_at = excluded.last_seen_at')
            .bind(deviceId, account.player_id, b.platform, now, now)
            .run();
        const { pair } = await this.issue(account.player_id, deviceId, 1, now);
        return { ok: true, pair, platform: b.platform as ServerPlatform };
    }

    /** POST /api/v1/auth/restore：冷靜期內用同一裝置取消刪除（SRV-12 第 4.1 節第 3 點），回新權杖 */
    async restore(body: unknown, now: number): Promise<AuthOutcome> {
        const b = body as Partial<{ v: number; deviceId: string; platform: ServerPlatform }>;
        if (typeof b?.v !== 'number' || !isValidDeviceId(b.deviceId) || !PLATFORMS.includes(b.platform as ServerPlatform)) {
            return bad('auth/restore 需要 v、deviceId、platform');
        }
        const account = await this.db
            .prepare(
                'SELECT a.player_id, a.status, a.deletion_requested_at, a.google_sub, a.apple_sub, a.web_sub FROM devices d JOIN accounts a ON a.player_id = d.player_id WHERE d.device_id = ?',
            )
            .bind(b.deviceId)
            .first<AccountRow>();
        if (!account || account.status === 'deleted') return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '帳號已刪除' };
        const at = account.deletion_requested_at;
        if (at == null) return bad('這個帳號沒有刪除申請');
        if (now >= at + DELETION_COOLDOWN_MS) return { ok: false, err: API_ERRORS.ACCOUNT_DELETED, message: '冷靜期已過，帳號將被刪除' };
        await this.db.batch([
            this.db.prepare('UPDATE accounts SET deletion_requested_at = NULL, last_seen_at = ? WHERE player_id = ?').bind(now, account.player_id),
            this.db.prepare('UPDATE devices SET last_seen_at = ? WHERE device_id = ?').bind(now, b.deviceId),
        ]);
        const { pair } = await this.issue(account.player_id, b.deviceId as string, linkedOf(account), now);
        return { ok: true, pair, platform: b.platform as ServerPlatform };
    }

    private async reuseDetected(playerId: string, deviceId: string, now: number): Promise<AuthOutcome> {
        await this.db.batch([
            this.db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE player_id = ? AND revoked_at IS NULL').bind(now, playerId),
            this.db
                .prepare('INSERT INTO anomaly_log (player_id, code, detail_json, created_at) VALUES (?, ?, ?, ?)')
                .bind(playerId, 'E792', JSON.stringify({ kind: 'refresh-reuse', deviceId }), now),
        ]);
        return { ok: false, err: API_ERRORS.AUTH_REFRESH_REVOKED, message: '登入狀態已失效，請重新登入' };
    }

    private loadAccount(playerId: string): Promise<AccountRow | null> {
        return this.db
            .prepare('SELECT player_id, status, deletion_requested_at, google_sub, apple_sub, web_sub FROM accounts WHERE player_id = ?')
            .bind(playerId)
            .first<AccountRow>();
    }

    private async issue(
        playerId: string,
        deviceId: string,
        lnk: 0 | 1,
        now: number,
        pre?: { token: string; hash: string },
    ): Promise<{ pair: TokenPair; refreshHash: string }> {
        const refreshToken = pre?.token ?? randomToken();
        const refreshHash = pre?.hash ?? (await sha256Hex(refreshToken));
        const accessExpiresAt = now + ACCESS_TTL_MS;
        const refreshExpiresAt = now + REFRESH_TTL_MS;
        const claims: AccessClaims = {
            sub: playerId,
            did: deviceId,
            iat: Math.floor(now / 1000),
            exp: Math.floor(accessExpiresAt / 1000),
            kv: this.key.kv,
            lnk,
        };
        await this.db
            .prepare('INSERT INTO refresh_tokens (token_hash, player_id, device_id, expires_at) VALUES (?, ?, ?, ?)')
            .bind(refreshHash, playerId, deviceId, refreshExpiresAt)
            .run();
        const pair: TokenPair = {
            playerId,
            accessToken: await signAccessToken(claims, this.key),
            accessExpiresAt,
            refreshToken,
            refreshExpiresAt,
            serverTime: now,
        };
        return { pair, refreshHash };
    }
}
