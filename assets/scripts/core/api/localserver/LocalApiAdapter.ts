// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.2 分層、§5.4 冪等、§5.8 同一介面雙 adapter；PROG-2-9201
/**
 * LocalApiAdapter — 本機伺服器 adapter（單機時的「伺服器」）。
 *
 * 實作 IApiClient：命令路由、版本與權威欄位檢查、冪等重送、同玩家命令序列化、saveRev 遞增、事件推送。
 * 結算、扣款、存檔都在這層（透過各命令處理器掛上的 port）。日後換成網路 adapter，玩法程式零修改。
 * 純邏輯，不 import cc。
 *
 * Unity 對照：像一個同進程的 BackendStub，介面與真後端一致，只是函式呼叫而非 HTTP。
 */
import { API_COMMANDS, FORBIDDEN_AUTHORITY_FIELDS, type ApiCommandName } from '../../../shared/api/ApiCommands';
import { API_ERRORS, ApiError, buildFail, type ApiErrorKey } from '../../../shared/api/ApiErrors';
import { buildIdemKey, IdempotencyStore } from '../../../shared/api/ApiIdempotency';
import {
    API_PROTOCOL_VERSION,
    type ApiCmdOptions, type ApiDeltaOp, type ApiEvent, type ApiReadModel, type ApiRequest, type ApiResult, type Unsubscribe,
} from '../../../shared/api/ApiProtocol';
import type { IApiClient } from '../../../shared/api/IApiClient';
import { tierOf, isOutboxTier, type TierContext } from '../../../shared/api/CommandTier';
import { RULE_VER } from '../../../shared/api/RuleVersion';
import type { CommandRecord, SeedRef } from '../../../shared/api/ServerProtocol';
import { commandResultHash } from '../../../shared/api/CommandResultHash';
import type { SeedDrawOptions, SeedPeek, SeedPool } from '../seed/SeedPool';

export interface HandlerContext {
    request: ApiRequest;
    nowMs: number;
    /** 目前存檔版本戳（本命令成功遞增之前） */
    saveRev: number;
    /** 讀檔後把持久化的版本戳併進來（取較大者） */
    syncRev(rev: number): void;
    /**
     * 取這筆命令的種子（PROG-2-12480，SRV-01 第 6.1 節）：只有掛了種子池才有。
     * 種子來源自動寫進命令紀錄的 seedRef；命令成功產生紀錄才前進，一筆命令只能取一次。
     * 回 needs_online 時處理器自行決定（通常丟 ONLINE_ONLY）。
     */
    drawSeed?(purpose: string, opts?: SeedDrawOptions): SeedPeek;
}

export interface HandlerOutcome<T = unknown> {
    result: T;
    delta?: ApiDeltaOp[];
    /** rev 由 adapter 填；事件名稱見總綱 §5.6 */
    events?: Array<{ evt: string; data?: unknown }>;
    /** 用到亂數的 B 級命令回報種子來源，寫進 CommandRecord（doc_spec_1609 §3） */
    seedRef?: SeedRef;
    /**
     * B 級命令的產出（只含可重演的結果，例：wallet.earn 的 { gold: 100 }，不含餘額），
     * 由 adapter 算成 CommandRecord.localResultHash；格式必須與伺服器重演器一致（doc_spec_1609 §4.1；PROG-2-12289）
     */
    output?: unknown;
    /**
     * 寫進命令紀錄的參數（預設＝玩家送來的 args）。用在重演需要、但玩家不能自報的成交當下狀態
     * （例：rival.trade 的是否結盟、季序，PROG-2-12551）。
     */
    recordArgs?: Record<string, unknown>;
}

export type CommandHandler = (args: Record<string, unknown>, ctx: HandlerContext) => Promise<HandlerOutcome> | HandlerOutcome;

export interface LocalApiAdapterOptions {
    now?: () => number;
    /** 起始存檔版本戳；讀檔後由 save.load 併入 */
    initialRev?: number;
    /** 維護中旗標（E104）；回傳 true 時拒絕所有命令 */
    maintenance?: () => boolean;
    /**
     * B 級命令成功後交出一筆命令紀錄（doc_spec_1617 §3；PROG-2-11663）。
     * 持久化 outbox 見 core/api/outbox（PROG-2-11662）；不給就不產生紀錄（伺服器端的 PlayerAuthority 不給）。
     */
    onCommandRecord?: (record: CommandRecord) => void;
    /** 目前配表版本，填進 CommandRecord.configVer；不給時填 'unknown' */
    configVer?: () => string;
    /** tierOf 查獎池、貨架貨幣用 */
    tierContext?: TierContext;
    /** 上次被伺服器確認的命令序號；下一筆紀錄從它 +1 */
    lastRecordSeq?: number;
    /** 客戶端種子池（PROG-2-12480）；給了處理器才有 ctx.drawSeed */
    seedPool?: SeedPool;
}

export class LocalApiAdapter implements IApiClient {
    public readonly mode = 'local' as const;
    private readonly _handlers = new Map<string, CommandHandler>();
    private readonly _idem = new IdempotencyStore();
    private readonly _subscribers = new Map<string, Array<(e: ApiEvent) => void>>();
    private readonly _now: () => number;
    private readonly _maintenance: () => boolean;
    private readonly _onRecord?: (record: CommandRecord) => void;
    private readonly _configVer: () => string;
    private readonly _tierContext: TierContext;
    private readonly _seedPool?: SeedPool;
    private _recordSeq: number;
    private _rev: number;
    private _serverTime = 0;
    private _reqSeq = 0;
    /** 同一玩家的命令在權威端序列化執行 */
    private _tail: Promise<unknown> = Promise.resolve();

    public constructor(opts: LocalApiAdapterOptions = {}) {
        this._now = opts.now ?? (() => Date.now());
        this._maintenance = opts.maintenance ?? (() => false);
        this._rev = Math.max(0, Math.floor(opts.initialRev ?? 0));
        this._onRecord = opts.onCommandRecord;
        this._configVer = opts.configVer ?? (() => 'unknown');
        this._tierContext = opts.tierContext ?? {};
        this._recordSeq = Math.max(0, Math.floor(opts.lastRecordSeq ?? 0));
        this._seedPool = opts.seedPool;
    }

    public get view(): ApiReadModel {
        return { saveRev: this._rev, serverTime: this._serverTime };
    }

    /** 掛上命令處理器；命令名必須先登錄在 API_COMMANDS，重複掛上以後者為準（換 port 用） */
    public register(name: ApiCommandName, handler: CommandHandler): void {
        this._handlers.set(name, handler);
    }

    public unregister(name: ApiCommandName): void {
        this._handlers.delete(name);
    }

    /**
     * 命令層互相呼叫（獎勵發物品走 item.grant、發貨幣走錢包…）：直接執行已掛上的處理器，
     * 不經佇列、冪等與 saveRev 檢查。只能在「已經在某個命令處理器裡」使用（外層命令已排進佇列並負責冪等）；
     * 從外部呼叫請用 cmd／query。處理器丟出的 ApiError 原樣往上丟，讓外層命令整筆失敗或回滾。
     */
    public async invoke(name: ApiCommandName, args: Record<string, unknown>): Promise<HandlerOutcome> {
        const handler = this._handlers.get(name);
        if (!handler) throw new ApiError('COMMAND_UNKNOWN', `未知命令 ${name}`);
        const seq = ++this._reqSeq;
        return handler(args, {
            request: this._buildRequest(name, args, undefined, seq),
            nowMs: this._now(),
            saveRev: this._rev,
            syncRev: () => undefined,
        });
    }

    public subscribe(evt: string, handler: (e: ApiEvent) => void): Unsubscribe {
        const list = this._subscribers.get(evt) ?? [];
        list.push(handler);
        this._subscribers.set(evt, list);
        return () => {
            const current = this._subscribers.get(evt) ?? [];
            this._subscribers.set(evt, current.filter((h) => h !== handler));
        };
    }

    public cmd<T = unknown>(name: string, args: unknown, opts: ApiCmdOptions = {}): Promise<ApiResult<T>> {
        const seq = ++this._reqSeq;
        const idemKey = opts.idemKey ?? buildIdemKey(name, 'self', this._rev, seq);
        return this.handle<T>(this._buildRequest(name, args, idemKey, seq));
    }

    public query<T = unknown>(name: string, args: unknown = {}): Promise<ApiResult<T>> {
        const seq = ++this._reqSeq;
        return this.handle<T>(this._buildRequest(name, args, undefined, seq));
    }

    /**
     * 伺服器端入口：吃一個完整封包、回一個完整回應。網路 adapter 的對端與契約測試都呼叫它。
     * 同一玩家的命令排成佇列依序執行；處理器丟出的例外轉成失敗封包，不會中斷佇列。
     */
    public handle<T = unknown>(req: ApiRequest): Promise<ApiResult<T>> {
        const run = this._tail.then(() => this._execute(req));
        this._tail = run.catch(() => undefined);
        return run as Promise<ApiResult<T>>;
    }

    private _buildRequest(cmd: string, args: unknown, idemKey: string | undefined, seq: number): ApiRequest {
        return {
            v: API_PROTOCOL_VERSION,
            reqId: `r_${this._now()}_${seq}`,
            ...(idemKey !== undefined ? { idemKey } : {}),
            cmd,
            saveRev: this._rev,
            clientTime: this._now(),
            args: args ?? {},
        };
    }

    private async _execute(req: ApiRequest): Promise<ApiResult> {
        const nowMs = this._now();
        this._serverTime = nowMs;
        const fail = (key: ApiErrorKey, message: string): ApiResult => buildFail(req.reqId, API_ERRORS[key], message, nowMs, this._rev);

        if (this._maintenance()) return fail('MAINTENANCE', '維護中');
        if (!Number.isInteger(req.v) || req.v < 0 || req.v > API_PROTOCOL_VERSION) return fail('SCHEMA_TOO_OLD', `不支援的協定版本 ${String(req.v)}`);
        const meta = Object.prototype.hasOwnProperty.call(API_COMMANDS, req.cmd) ? API_COMMANDS[req.cmd as ApiCommandName] : undefined;
        const handler = this._handlers.get(req.cmd);
        if (!meta || !handler) return fail('COMMAND_UNKNOWN', `未知命令 ${String(req.cmd)}`);
        // v=0 視為舊協定，只允許存檔命令（總綱 §5.12）
        if (req.v === 0 && req.cmd.indexOf('save.') !== 0) return fail('SCHEMA_TOO_OLD', '舊協定只允許存檔命令');
        if (!req.args || typeof req.args !== 'object' || Array.isArray(req.args)) return fail('INVALID_SCHEMA', 'args 必須是物件');
        const args = req.args as Record<string, unknown>;

        if (meta.kind === 'cmd') {
            if (!req.idemKey) return fail('INVALID_SCHEMA', '會改狀態的命令必須帶 idemKey');
            const forbidden = FORBIDDEN_AUTHORITY_FIELDS.find((k) => Object.prototype.hasOwnProperty.call(args, k));
            if (forbidden) return fail('FORBIDDEN_FIELD', `命令不得帶權威欄位 ${forbidden}`);
            const hit = this._idem.get(req.idemKey, nowMs);
            if (hit) {
                return { ...hit, reqId: req.reqId, replayed: true, errorCode: 'E101' } as ApiResult;
            }
            if (meta.revGuard && typeof req.saveRev === 'number' && req.saveRev < this._rev) {
                return fail('REV_CONFLICT', `saveRev 落後：客戶端 ${req.saveRev}、權威端 ${this._rev}`);
            }
        }

        let outcome: HandlerOutcome;
        let drawn: { purpose: string; ref: SeedRef } | undefined;
        const pool = meta.kind === 'cmd' ? this._seedPool : undefined;
        try {
            outcome = await handler(args, {
                request: req,
                nowMs,
                saveRev: this._rev,
                syncRev: (rev) => { if (Number.isInteger(rev) && rev > this._rev) this._rev = rev; },
                ...(pool ? {
                    drawSeed: (purpose: string, drawOpts?: SeedDrawOptions): SeedPeek => {
                        if (drawn) throw new Error('一筆命令只能取一次種子');
                        // 紀錄序號在成功後才 +1，這裡先用下一個（同一玩家的命令依序執行）
                        const peek = pool.peek(purpose, this._recordSeq + 1, drawOpts);
                        if (peek.ok) drawn = { purpose, ref: peek.ref };
                        return peek;
                    },
                } : {}),
            });
            if (drawn && !outcome.seedRef) outcome = { ...outcome, seedRef: drawn.ref };
        } catch (error) {
            if (error instanceof ApiError) return buildFail(req.reqId, error.def, error.message, nowMs, this._rev);
            return buildFail(req.reqId, { code: 'E199', reason: 'INTERNAL_ERROR', retryable: true }, error instanceof Error ? error.message : String(error), nowMs, this._rev);
        }

        if (meta.kind === 'cmd') this._rev += 1;
        const events: ApiEvent[] = (outcome.events ?? []).map((e) => ({ evt: e.evt, rev: this._rev, data: e.data }));
        const ok: ApiResult = {
            v: API_PROTOCOL_VERSION,
            reqId: req.reqId,
            ok: true,
            saveRev: this._rev,
            serverTime: nowMs,
            result: outcome.result,
            ...(outcome.delta ? { delta: outcome.delta } : {}),
            ...(events.length > 0 ? { events } : {}),
        };
        if (meta.kind === 'cmd' && req.idemKey) this._idem.put(req.idemKey, ok, nowMs);
        if (meta.kind === 'cmd' && req.idemKey) {
            const emitted = this._emitRecord(req, args, outcome, nowMs);
            // 有命令紀錄才前進種子；沒紀錄（不是 B 級、沒接 outbox）就當沒取過
            if (emitted && drawn && pool && outcome.seedRef === drawn.ref) {
                try { pool.consume(drawn.purpose, drawn.ref); } catch { /* 種子池被外部改過；伺服器會記 E710，不影響命令結果 */ }
            }
        }
        for (const e of events) this._publish(e);
        return ok;
    }

    /** 讀檔還原 outbox 後呼叫：下一筆紀錄序號接在 lastSeq 之後（只往前，不倒退；PROG-2-11662） */
    public syncRecordSeq(lastSeq: number): void {
        if (Number.isInteger(lastSeq) && lastSeq > this._recordSeq) this._recordSeq = lastSeq;
    }

    /** B 級命令成功（且不是冪等重送）才產生紀錄；A、C 級與查詢不產生 */
    private _emitRecord(req: ApiRequest, args: Record<string, unknown>, outcome: HandlerOutcome, nowMs: number): boolean {
        if (!this._onRecord || !req.idemKey) return false;
        if (!isOutboxTier(tierOf(req.cmd, args, this._tierContext))) return false;
        this._recordSeq += 1;
        const record: CommandRecord = {
            seq: this._recordSeq,
            name: req.cmd,
            args: outcome.recordArgs ?? args,
            idemKey: req.idemKey,
            configVer: this._configVer(),
            ruleVer: RULE_VER,
            clientTime: nowMs,
            ...(outcome.seedRef ? { seedRef: outcome.seedRef } : {}),
            ...(outcome.output !== undefined ? { localResultHash: commandResultHash(req.cmd, outcome.output) } : {}),
        };
        try { this._onRecord(record); } catch { /* outbox 壞掉不影響命令結果 */ }
        return true;
    }

    private _publish(e: ApiEvent): void {
        const list = this._subscribers.get(e.evt);
        if (!list) return;
        for (const handler of list.slice()) {
            try { handler(e); } catch { /* 訂閱者壞掉不影響命令結果 */ }
        }
    }
}
