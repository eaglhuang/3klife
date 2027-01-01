// @spec-source → 伺服器程式模組拆分與開發任務規格書 (doc_spec_1617) §3；命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §6；PROG-2-12501
/**
 * ServerLink — 遊戲端的伺服器連線組裝：傳輸、訪客登入、種子池、命令上傳。
 * `sync()` 做一輪「登入 → 補預發種子 → 上傳 outbox」；連不上就回報離線，遊戲照常離線玩。
 * 權杖、裝置 ID、種子池快照、伺服器存檔版本存在本機儲存（KeyValueStore），重開遊戲沿用。
 *
 * Unity 對照：像一個 NetworkSession 元件，持有連線、登入狀態與待送佇列；場景只管呼叫 Sync()。
 */
import type { ContentVersions, ServerPlatform } from '../../../shared/api/ServerProtocol';
import type { RewardPityView } from '../../../shared/api/ApiCommands';
import type { RewardEffectDef } from '../../../shared/reward/RewardConfig';
import { API_PROTOCOL_VERSION } from '../../../shared/api/ApiProtocol';
import type { CommandOutbox } from '../outbox/CommandOutbox';
import { SeedPool, type SeedPoolSnapshot } from '../seed/SeedPool';
import { REWARD_SEED_PURPOSE } from '../../../shared/reward/RewardRules';
import { AuthSession, type StoredAuth, type TokenStore } from './AuthSession';
import { uploadOutbox, type UploadResult, type UploadState } from './CommandUploader';
import { API_ERRORS } from '../../../shared/api/ApiErrors';
import type { ProgressTakeover } from './ProgressTakeover';
import { HttpTransport, type FetchLike } from './HttpTransport';
import { refillSeedPool } from './SeedBatchClient';

/** 本機鍵值儲存（cc.sys.localStorage、瀏覽器 localStorage 都符合） */
export interface KeyValueStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

/**
 * 連線資料的本機儲存：權杖、裝置 ID、種子池快照屬於連線層，不是遊戲存檔（clientOwned），
 * 所以放在 API 層這裡取瀏覽器／原生的 localStorage；取不到回 null＝不連線。
 */
export function defaultKeyValueStore(): KeyValueStore | null {
    const g = globalThis as { localStorage?: KeyValueStore; cc?: { sys?: { localStorage?: KeyValueStore } } };
    return g.cc?.sys?.localStorage ?? g.localStorage ?? null;
}

export const SERVER_LINK_KEYS = {
    auth: 'server.auth',
    deviceId: 'server.deviceId',
    seedPool: 'server.seedPool',
    baseRev: 'server.baseRev',
} as const;

/** 目前會領預發種子的用途（獎勵抽獎；學府、子嗣命令化後再加，SRV-14 第 6.3 節） */
export const DEFAULT_SEED_PURPOSES: readonly string[] = [REWARD_SEED_PURPOSE];

export interface ServerLinkOptions {
    baseUrl: string;
    fetch: FetchLike;
    platform: ServerPlatform;
    clientVersion: string;
    storage: KeyValueStore;
    outbox: CommandOutbox;
    have?: () => ContentVersions;
    seedPurposes?: readonly string[];
    newDeviceId?: () => string;
    now?: () => number;
    /** 存檔被封鎖（讀檔失敗、舊分頁）時回 false：不上傳、不送指令、不寫本機 */
    writable?: () => Promise<boolean>;
    /** 同上的同步版，給 saveSeedPool 用 */
    blocked?: () => boolean;
    /** 舊手機進度被接走（E717）：先備份再提示，提示期間暫停上傳（總PM 2027-01-01 13:22） */
    takeover?: ProgressTakeover;
    /** 目前這局的遊戲編號（存檔的 npcPlayerId）；帶上後伺服器能分辨新局與舊手機（PROG-2-12727） */
    gameId?: () => string | undefined;
}

/** 伺服器抽 gems 池的參數與結果（PROG-2-12528；伺服器端 PROG-2-12527） */
export interface ServerRollArgs {
    poolId: string;
    count: number;
    grantKey: string;
    source: { kind: string; ref?: string };
    /** 十連用券抵掉幾抽後剩下的抽數，照十連的每抽價算 */
    tenPull?: boolean;
}

export interface ServerRollResult {
    grantKey: string;
    poolId: string;
    count: number;
    spent: Record<string, number>;
    items: Array<{ entryId: string; tier: string; effect: RewardEffectDef }>;
    pities: RewardPityView[];
    /** 本池抽後的保底與累計計數（PROG-2-12541） */
    counters?: Record<string, number>;
    balance: Record<string, number>;
}

type ServerCmdFail = { ok: false; reason: 'offline' | 'rejected'; errorCode?: string; message?: string };

export type ServerRollOutcome =
    | { ok: true; result: ServerRollResult }
    | ServerCmdFail;

/** 伺服器天命兌換（PROG-2-12541） */
export interface ServerRedeemResult {
    grantKey: string;
    poolId: string;
    targetId: string;
    counters: Record<string, number>;
}

/** 通商節鉞刷新令（PROG-2-12550）：只送哪國、哪一季；價格與免費次數由伺服器決定 */
export interface ServerRivalRefreshArgs {
    nationId: string;
    season: number;
}

export interface ServerRivalRefreshResult {
    nationId: string;
    season: number;
    free: boolean;
    spent: { gems: number };
    balance: { gems: number };
}

export type ServerRivalRefreshOutcome =
    | { ok: true; result: ServerRivalRefreshResult }
    | { ok: false; reason: 'offline' | 'rejected'; errorCode?: string; message?: string };

export type ServerRivalRefreshFn = (args: ServerRivalRefreshArgs) => Promise<ServerRivalRefreshOutcome>;

export interface ServerSyncReport {
    online: boolean;
    signedIn: boolean;
    seedsRefilled: string[];
    upload: UploadResult;
}

function readJson<T>(storage: KeyValueStore, key: string): T | null {
    try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) as T : null;
    } catch {
        return null;
    }
}

class StorageTokenStore implements TokenStore {
    public constructor(private readonly _s: KeyValueStore) {}
    public loadAuth(): StoredAuth | null { return readJson<StoredAuth>(this._s, SERVER_LINK_KEYS.auth); }
    public saveAuth(auth: StoredAuth | null): void { this._s.setItem(SERVER_LINK_KEYS.auth, auth ? JSON.stringify(auth) : ''); }
    public loadDeviceId(): string | null { return this._s.getItem(SERVER_LINK_KEYS.deviceId) || null; }
    public saveDeviceId(id: string): void { this._s.setItem(SERVER_LINK_KEYS.deviceId, id); }
}

export class ServerLink {
    public readonly transport: HttpTransport;
    public readonly auth: AuthSession;
    public readonly seedPool: SeedPool;
    private readonly _state: UploadState;
    private _running: Promise<ServerSyncReport> | null = null;

    public constructor(private readonly _opts: ServerLinkOptions) {
        this.transport = new HttpTransport({ baseUrl: _opts.baseUrl, fetch: _opts.fetch, platform: _opts.platform, clientVersion: _opts.clientVersion });
        this.auth = new AuthSession(this.transport, new StorageTokenStore(_opts.storage), {
            clientVersion: _opts.clientVersion,
            ...(_opts.now ? { now: _opts.now } : {}),
            ...(_opts.newDeviceId ? { newDeviceId: _opts.newDeviceId } : {}),
        });
        this.seedPool = new SeedPool(readJson<SeedPoolSnapshot>(_opts.storage, SERVER_LINK_KEYS.seedPool) ?? undefined);
        const rev = Number(_opts.storage.getItem(SERVER_LINK_KEYS.baseRev) ?? '');
        this._state = { baseRev: _opts.storage.getItem(SERVER_LINK_KEYS.baseRev) !== null && Number.isInteger(rev) ? rev : null };
    }

    /** 種子池有變動（本機用掉或領到新批）後存回本機儲存；本機 adapter 取種子後也要呼叫 */
    public saveSeedPool(): void {
        if (this._opts.blocked?.()) return;
        this._opts.storage.setItem(SERVER_LINK_KEYS.seedPool, JSON.stringify(this.seedPool.snapshot()));
    }

    /**
     * 伺服器抽 gems 池（PROG-2-12528）：POST /api/v1/cmd reward.roll，帶 idemKey（同 grantKey 重送回原結果）與 configVer。
     * 連不上回 offline；伺服器拒絕回 rejected 與錯誤碼。
     */
    public async serverRoll(args: ServerRollArgs, configVer: string): Promise<ServerRollOutcome> {
        return this._cmd<ServerRollResult>('reward.roll', args as unknown as Record<string, unknown>, `roll:${args.grantKey}`, configVer, (r) => Array.isArray(r.items));
    }

    /** 伺服器天命兌換（PROG-2-12541）：POST /api/v1/cmd reward.pity.redeem；同 grantKey 重送回原結果 */
    public async serverRedeem(args: { poolId: string; grantKey: string; targetId: string }, configVer: string): Promise<{ ok: true; result: ServerRedeemResult } | ServerCmdFail> {
        return this._cmd<ServerRedeemResult>('reward.pity.redeem', args, `redeem:${args.grantKey}`, configVer, (r) => !!r.counters && typeof r.counters === 'object');
    }

    /** 舊保底交給伺服器（PROG-2-12542）：伺服器每池只收一次；連不上回 offline */
    public async importLegacyPity(poolId: string, counters: Record<string, number>, configVer: string): Promise<'ok' | 'offline' | 'rejected'> {
        const out = await this._cmd<{ imported: boolean }>('reward.importLegacyPity', { poolId, counters }, `legacy-pity:${poolId}`, configVer, () => true);
        return out.ok ? 'ok' : out.reason;
    }

    /** 送一個 A 級命令到 /api/v1/cmd；連不上回 offline，伺服器拒絕回 rejected 與錯誤碼 */
    private async _cmd<T>(cmd: string, args: Record<string, unknown>, idemKey: string, configVer: string, valid: (r: T) => boolean): Promise<{ ok: true; result: T } | ServerCmdFail> {
        if (this._opts.writable && !(await this._opts.writable())) return { ok: false, reason: 'offline' };
        const token = await this.auth.accessToken();
        if (!token) return { ok: false, reason: 'offline' };
        const res = await this.transport.post('/api/v1/cmd', {
            v: API_PROTOCOL_VERSION, reqId: `${cmd}_${idemKey}`, clientTime: Date.now(), cmd, args, idemKey, configVer,
        }, token);
        if (res.kind === 'network') return { ok: false, reason: 'offline' };
        const b = res.body as { ok?: unknown; result?: T; errorCode?: unknown; message?: unknown } | null;
        if (b && b.ok === true && b.result && valid(b.result)) return { ok: true, result: b.result };
        return {
            ok: false, reason: 'rejected',
            ...(typeof b?.errorCode === 'string' ? { errorCode: b.errorCode } : {}),
            ...(typeof b?.message === 'string' ? { message: b.message } : {}),
        };
    }

    /**
     * 通商節鉞刷新令（PROG-2-12550）：POST /api/v1/cmd rival.refreshTrade；伺服器扣 gems、記免費次數與同季同國紀錄。
     * idemKey 由國別與季組成，重送拿回原結果、不重複扣款。連不上回 offline；伺服器拒絕回 rejected 與錯誤碼。
     */
    public async serverRivalRefresh(args: ServerRivalRefreshArgs): Promise<ServerRivalRefreshOutcome> {
        if (this._opts.writable && !(await this._opts.writable())) return { ok: false, reason: 'offline' };
        const token = await this.auth.accessToken();
        if (!token) return { ok: false, reason: 'offline' };
        const key = `rival-refresh:${args.nationId}:${args.season}`;
        const res = await this.transport.post('/api/v1/cmd', {
            v: API_PROTOCOL_VERSION, reqId: key, clientTime: Date.now(), cmd: 'rival.refreshTrade', args: { nationId: args.nationId, season: args.season }, idemKey: key,
        }, token);
        if (res.kind === 'network') return { ok: false, reason: 'offline' };
        const b = res.body as { ok?: unknown; result?: ServerRivalRefreshResult; errorCode?: unknown; message?: unknown } | null;
        if (b && b.ok === true && b.result && typeof b.result.spent?.gems === 'number') return { ok: true, result: b.result };
        return {
            ok: false, reason: 'rejected',
            ...(typeof b?.errorCode === 'string' ? { errorCode: b.errorCode } : {}),
            ...(typeof b?.message === 'string' ? { message: b.message } : {}),
        };
    }

    /** 一輪同步；同時間只跑一輪，重複呼叫拿到同一個結果 */
    public sync(): Promise<ServerSyncReport> {
        if (!this._running) {
            this._running = this._sync().finally(() => { this._running = null; });
        }
        return this._running;
    }

    private async _sync(): Promise<ServerSyncReport> {
        if (this._opts.writable && !(await this._opts.writable())) return { online: false, signedIn: false, seedsRefilled: [], upload: { kind: 'offline' } };
        const token = await this.auth.accessToken();
        if (!token) return { online: false, signedIn: false, seedsRefilled: [], upload: { kind: 'offline' } };
        const seedsRefilled: string[] = [];
        for (const purpose of this._opts.seedPurposes ?? DEFAULT_SEED_PURPOSES) {
            if (await refillSeedPool(this.seedPool, this.transport, this.auth, purpose)) seedsRefilled.push(purpose);
        }
        if (seedsRefilled.length > 0) this.saveSeedPool();
        const takeover = this._opts.takeover;
        const upload: UploadResult = takeover?.uploadsPaused
            ? { kind: 'rejected', errorCode: API_ERRORS.PROGRESS_TAKEN_OVER.code }
            : await uploadOutbox(this._opts.outbox, this.transport, token, this._state, this._opts.have?.() ?? { config: '' }, this._opts.gameId?.());
        if (takeover) await takeover.onUploadResult(upload);
        if (this._state.baseRev !== null && !this._opts.blocked?.()) this._opts.storage.setItem(SERVER_LINK_KEYS.baseRev, String(this._state.baseRev));
        return { online: upload.kind !== 'offline', signedIn: true, seedsRefilled, upload };
    }
}
