// @spec-source → 伺服器 API 端點與命令封包規格書 (doc_spec_1614) §2、§3、§8；共用框架總綱規格書 (doc_spec_1182) §5.8；PROG-2-11667
/**
 * RemoteApiAdapter — IApiClient 的遠端實作：把命令送到 Worker，回同樣長相的 ApiResult。
 *
 * 路由：save.pull → /save/pull、save.full → /save/full（先拿掉 A 級欄位）、其他命令 → /cmd、查詢 → /query。
 * 行為（SRV-06 第 8 章）：
 * - E790：auth/refresh 後用同一個 idemKey 重送一次；更新失敗或 E792 改重新訪客登入再送一次。
 * - 網路錯誤、5xx、E008、E104：同一個 idemKey 重送，最多 3 次，間隔 1、2、4 秒；仍失敗回 retryable:true。
 * - E797（帳號已刪除）：清掉權杖，原樣回失敗。
 * - 回應的 saveRev 比本機記住的舊：不倒退（舊回應晚到）。
 *
 * Unity 對照：像 RemoteBackendService，和本機的 BackendStub 實作同一個介面。
 */
import { API_COMMANDS, type ApiCommandName } from '../../../shared/api/ApiCommands';
import { API_ERRORS, buildFail, type ApiErrorDef } from '../../../shared/api/ApiErrors';
import { buildIdemKey } from '../../../shared/api/ApiIdempotency';
import {
    API_PROTOCOL_VERSION,
    type ApiCmdOptions, type ApiEvent, type ApiFail, type ApiReadModel, type ApiResult, type Unsubscribe,
} from '../../../shared/api/ApiProtocol';
import type { IApiClient } from '../../../shared/api/IApiClient';
import { stripAuthorityFields } from '../../../shared/api/ServerProtocol';
import type { AuthSession } from './AuthSession';
import type { HttpTransport, TransportResult } from './HttpTransport';

export interface RemoteApiAdapterOptions {
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    /** 可重試錯誤的等待間隔；長度就是最多重送次數（預設 1、2、4 秒） */
    retryDelaysMs?: readonly number[];
}

export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = Object.freeze([1_000, 2_000, 4_000]);

/** 這些錯誤碼用同一個 idemKey 重送（SRV-06 第 8 章） */
const RETRYABLE_CODES = new Set(['E008', 'E104']);

function pathOf(name: string): string {
    if (name === 'save.pull') return '/api/v1/save/pull';
    if (name === 'save.full') return '/api/v1/save/full';
    const meta = Object.prototype.hasOwnProperty.call(API_COMMANDS, name) ? API_COMMANDS[name as ApiCommandName] : undefined;
    return meta?.kind === 'query' ? '/api/v1/query' : '/api/v1/cmd';
}

function isApiResult(body: unknown): body is ApiResult {
    return !!body && typeof body === 'object' && typeof (body as { ok?: unknown }).ok === 'boolean';
}

export class RemoteApiAdapter implements IApiClient {
    public readonly mode = 'remote' as const;
    private readonly _now: () => number;
    private readonly _sleep: (ms: number) => Promise<void>;
    private readonly _delays: readonly number[];
    private readonly _subscribers = new Map<string, Array<(e: ApiEvent) => void>>();
    private _saveRev = 0;
    private _aRev = 0;
    private _serverTime = 0;
    private _seq = 0;

    public constructor(
        private readonly _transport: HttpTransport,
        private readonly _auth: AuthSession,
        opts: RemoteApiAdapterOptions = {},
    ) {
        this._now = opts.now ?? (() => Date.now());
        this._sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
        this._delays = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    }

    public get view(): ApiReadModel & { readonly aRev: number } {
        return { saveRev: this._saveRev, serverTime: this._serverTime, aRev: this._aRev };
    }

    public subscribe(evt: string, handler: (e: ApiEvent) => void): Unsubscribe {
        const list = this._subscribers.get(evt) ?? [];
        list.push(handler);
        this._subscribers.set(evt, list);
        return () => {
            this._subscribers.set(evt, (this._subscribers.get(evt) ?? []).filter((h) => h !== handler));
        };
    }

    public cmd<T = unknown>(name: string, args: unknown, opts: ApiCmdOptions = {}): Promise<ApiResult<T>> {
        const seq = ++this._seq;
        const idemKey = opts.idemKey ?? buildIdemKey(name, this._auth.playerId ?? 'self', this._saveRev, seq);
        let sendArgs = args ?? {};
        if (name === 'save.full') {
            const a = sendArgs as { snapshot?: unknown };
            sendArgs = { ...a, snapshot: stripAuthorityFields(a.snapshot) };
        }
        return this._send<T>(pathOf(name), name, sendArgs, idemKey, seq);
    }

    public query<T = unknown>(name: string, args: unknown = {}): Promise<ApiResult<T>> {
        const seq = ++this._seq;
        return this._send<T>(pathOf(name), name, args, undefined, seq);
    }

    private async _send<T>(path: string, cmd: string, args: unknown, idemKey: string | undefined, seq: number): Promise<ApiResult<T>> {
        const reqId = `r_${this._now()}_${seq}`;
        const body = {
            v: API_PROTOCOL_VERSION,
            reqId,
            ...(idemKey !== undefined ? { idemKey } : {}),
            cmd,
            saveRev: this._saveRev,
            clientTime: this._now(),
            args,
        };
        let refreshed = false;
        let reloggedIn = false;
        let attempt = 0;
        let last: { def: ApiErrorDef; message: string } = { def: API_ERRORS.ONLINE_ONLY, message: '連不上伺服器' };
        for (;;) {
            const token = await this._auth.accessToken();
            if (!token) {
                // 登入失敗：A 級功能先暫停，可重試（SRV-06 第 8 章）
                last = { def: API_ERRORS.ONLINE_ONLY, message: '登入伺服器失敗' };
            } else {
                const res = await this._transport.post(path, body, token);
                const handled = await this._classify(res);
                if (handled.kind === 'done') return this._accept(handled.result) as ApiResult<T>;
                if (handled.kind === 'reauth') {
                    if (handled.code === 'E790' && !refreshed) {
                        refreshed = true;
                        if (await this._auth.refresh()) continue;
                    }
                    if (!reloggedIn) {
                        reloggedIn = true;
                        this._auth.clear();
                        if (await this._auth.guest()) continue;
                    }
                    return buildFail(reqId, API_ERRORS.ONLINE_ONLY, '登入已失效，重新登入失敗', this._now(), this._saveRev) as ApiResult<T>;
                }
                last = { def: handled.def, message: handled.message };
            }
            if (attempt >= this._delays.length) break;
            await this._sleep(this._delays[attempt]);
            attempt += 1;
        }
        const fail: ApiFail = { ...buildFail(reqId, last.def, last.message, this._now(), this._saveRev), retryable: true };
        return fail as ApiResult<T>;
    }

    private async _classify(res: TransportResult): Promise<
        | { kind: 'done'; result: ApiResult }
        | { kind: 'reauth'; code: string }
        | { kind: 'retry'; def: ApiErrorDef; message: string }
    > {
        if (res.kind === 'network') return { kind: 'retry', def: API_ERRORS.ONLINE_ONLY, message: `網路錯誤：${res.message}` };
        const body = isApiResult(res.body) ? res.body : undefined;
        const code = body && body.ok === false ? body.errorCode : undefined;
        if (res.status === 401) {
            if (code === 'E797') {
                this._auth.clear();
                return { kind: 'done', result: body! };
            }
            return { kind: 'reauth', code: code ?? 'E791' };
        }
        if (res.status >= 500) {
            return { kind: 'retry', def: API_ERRORS.ONLINE_ONLY, message: `伺服器錯誤 HTTP ${res.status}` };
        }
        if (!body) return { kind: 'retry', def: API_ERRORS.ONLINE_ONLY, message: `無法解析的回應 HTTP ${res.status}` };
        if (code && RETRYABLE_CODES.has(code)) {
            const f = body as ApiFail;
            return { kind: 'retry', def: { code: f.errorCode, reason: f.reason, retryable: true }, message: f.message };
        }
        return { kind: 'done', result: body };
    }

    private _accept(res: ApiResult): ApiResult {
        if (typeof res.serverTime === 'number') this._serverTime = res.serverTime;
        // 舊回應晚到不倒退
        if (typeof res.saveRev === 'number' && res.saveRev > this._saveRev) this._saveRev = res.saveRev;
        if (res.ok) {
            if (typeof res.aRev === 'number' && res.aRev > this._aRev) this._aRev = res.aRev;
            for (const e of res.events ?? []) this._publish(e);
        }
        return res;
    }

    private _publish(e: ApiEvent): void {
        for (const handler of (this._subscribers.get(e.evt) ?? []).slice()) {
            try { handler(e); } catch { /* 訂閱者壞掉不影響命令結果 */ }
        }
    }
}
