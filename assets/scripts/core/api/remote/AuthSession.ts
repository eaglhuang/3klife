// @spec-source → 伺服器 API 端點與命令封包規格書 (doc_spec_1614) §5.1 帳號、§8 RemoteApiAdapter 行為；PROG-2-11667
/**
 * AuthSession — 訪客登入、權杖保存與更新（不 import cc；權杖存放位置由外部注入）。
 *
 * - 沒有權杖：auth/guest 換一組。
 * - 存取權杖過期（E790）：auth/refresh 換新（更新權杖每次輪替）。
 * - 更新失敗或被作廢（E792）：清掉權杖，重新 auth/guest。
 * - Web：更新權杖只在 HttpOnly cookie，本機存的是空字串（SRV-06 第 5.1.1 節第 6 點）。
 *
 * Unity 對照：像 AuthManager 單例，負責拿到可用的 Bearer token，呼叫端不碰登入細節。
 */
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import type { TokenPair } from '../../../shared/api/ServerProtocol';
import type { HttpTransport } from './HttpTransport';

export interface StoredAuth {
    playerId: string;
    accessToken: string;
    accessExpiresAt: number;
    refreshToken: string;
}

/** 權杖存放處（原生用安全儲存、Web 用 localStorage；測試用記憶體） */
export interface TokenStore {
    loadAuth(): StoredAuth | null;
    saveAuth(auth: StoredAuth | null): void;
    /** 安裝時產生一次的隨機裝置 ID；清權杖時保留 */
    loadDeviceId(): string | null;
    saveDeviceId(id: string): void;
}

export class MemoryTokenStore implements TokenStore {
    private _auth: StoredAuth | null = null;
    private _device: string | null = null;
    public loadAuth(): StoredAuth | null { return this._auth; }
    public saveAuth(auth: StoredAuth | null): void { this._auth = auth; }
    public loadDeviceId(): string | null { return this._device; }
    public saveDeviceId(id: string): void { this._device = id; }
}

export interface AuthSessionOptions {
    clientVersion: string;
    now?: () => number;
    /** 產生新的裝置 ID（預設 crypto.randomUUID） */
    newDeviceId?: () => string;
}

/** 提早 30 秒視為過期，避免剛好在路上過期 */
const EXPIRY_SKEW_MS = 30_000;

function defaultDeviceId(): string {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c?.randomUUID) return c.randomUUID();
    return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function okResult(body: unknown): TokenPair | undefined {
    const b = body as { ok?: boolean; result?: TokenPair } | null;
    return b && b.ok === true && b.result && typeof b.result.accessToken === 'string' ? b.result : undefined;
}

export class AuthSession {
    private readonly _now: () => number;
    private _pending: Promise<boolean> | null = null;

    public constructor(
        private readonly _transport: HttpTransport,
        private readonly _store: TokenStore,
        private readonly _opts: AuthSessionOptions,
    ) {
        this._now = _opts.now ?? (() => Date.now());
    }

    public get playerId(): string | null {
        return this._store.loadAuth()?.playerId ?? null;
    }

    public deviceId(): string {
        let id = this._store.loadDeviceId();
        if (!id) {
            id = (this._opts.newDeviceId ?? defaultDeviceId)();
            this._store.saveDeviceId(id);
        }
        return id;
    }

    /** 可用的存取權杖；沒有或快過期就先登入或更新。拿不到回 null */
    public async accessToken(): Promise<string | null> {
        const auth = this._store.loadAuth();
        if (auth && auth.accessExpiresAt - EXPIRY_SKEW_MS > this._now()) return auth.accessToken;
        const ok = auth ? (await this.refresh()) || (await this.guest()) : await this.guest();
        return ok ? this._store.loadAuth()?.accessToken ?? null : null;
    }

    /** 訪客登入；同時間只會有一個登入或更新在跑 */
    public guest(): Promise<boolean> {
        return this._single(async () => {
            const res = await this._transport.post('/api/v1/auth/guest', {
                v: API_PROTOCOL_VERSION,
                deviceId: this.deviceId(),
                platform: this._transport.platform,
                clientVersion: this._opts.clientVersion,
            });
            const pair = res.kind === 'http' ? okResult(res.body) : undefined;
            if (!pair) return false;
            this._save(pair);
            return true;
        });
    }

    /** 用更新權杖換新；被作廢或失敗時清掉權杖並回 false */
    public refresh(): Promise<boolean> {
        return this._single(async () => {
            const auth = this._store.loadAuth();
            if (!auth) return false;
            const res = await this._transport.post('/api/v1/auth/refresh', {
                v: API_PROTOCOL_VERSION,
                refreshToken: auth.refreshToken,
                deviceId: this.deviceId(),
            });
            const pair = res.kind === 'http' ? okResult(res.body) : undefined;
            if (!pair) {
                // 網路問題不清權杖（下次再試）；伺服器明確拒絕才清
                if (res.kind === 'http' && res.status === 401) this._store.saveAuth(null);
                return false;
            }
            this._save(pair);
            return true;
        });
    }

    /** 帳號已刪除或要重新登入時清掉權杖（裝置 ID 保留） */
    public clear(): void {
        this._store.saveAuth(null);
    }

    /** 外部（例如綁定帳號後）拿到新權杖組時寫回 */
    public adopt(pair: TokenPair): void {
        this._save(pair);
    }

    private _save(pair: TokenPair): void {
        const prev = this._store.loadAuth();
        this._store.saveAuth({
            playerId: pair.playerId,
            accessToken: pair.accessToken,
            accessExpiresAt: pair.accessExpiresAt,
            // Web 回空字串（cookie 才是本體），沿用空字串即可
            refreshToken: pair.refreshToken || (this._transport.platform === 'web' ? '' : prev?.refreshToken ?? ''),
        });
    }

    private _single(fn: () => Promise<boolean>): Promise<boolean> {
        if (this._pending) return this._pending;
        const p = fn().finally(() => { this._pending = null; });
        this._pending = p;
        return p;
    }
}
