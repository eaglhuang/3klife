// @spec-source → 伺服器程式模組拆分與開發任務規格書 (doc_spec_1617) §3；伺服器API端點與命令封包規格書 (doc_spec_1614) §4；PROG-2-11667
/**
 * HybridApiClient — 依命令級別分流（doc_spec_1617 §3）：
 * - A 級：在線 → 遠端；離線 → 直接回 E706 ONLINE_ONLY（不排 outbox）。
 * - B、C 級：本機 LocalApiAdapter 立即回應；B 級成功後由本機 adapter 寫進 CommandOutbox（core/api/outbox，PROG-2-11662），上傳由 PROG-2-11669 接。
 * - save.*：本機存檔照舊；雲端備份與下載走明確的 backupToCloud()／pullFromCloud()。
 * - 標記「必須用伺服器預發種子」的擲骰，沒有預發種子時回 E706，不改用本機種子（TC-SRV-SYNC-18）。
 *
 * Unity 對照：像一個 BackendRouter，同一個 IBackendService 介面背後依命令分給本機或伺服器。
 */
import { API_ERRORS, buildFail } from '../../../shared/api/ApiErrors';
import type { ApiCmdOptions, ApiEvent, ApiReadModel, ApiResult, Unsubscribe } from '../../../shared/api/ApiProtocol';
import { tierOf, type TierContext } from '../../../shared/api/CommandTier';
import type { IApiClient } from '../../../shared/api/IApiClient';
import type { SaveFullResponse, SavePullResponse } from '../../../shared/api/ServerProtocol';

export interface HybridApiClientOptions {
    /** 目前是否在線（例：上一次請求成功且未收到系統離線事件） */
    isOnline: () => boolean;
    /** 依參數判斷級別時需要的配表查詢（轉蛋池、商品幣別） */
    tierContext?: TierContext;
    /** 這個命令是否必須用伺服器預發種子 */
    requiresIssuedSeed?: (name: string, args: unknown) => boolean;
    /** 目前手上是否還有未用的預發種子 */
    hasIssuedSeed?: () => boolean;
    now?: () => number;
}

export class HybridApiClient implements IApiClient {
    public readonly mode = 'hybrid' as const;
    private readonly _now: () => number;
    private _seq = 0;

    public constructor(
        private readonly _local: IApiClient,
        private readonly _remote: IApiClient,
        private readonly _opts: HybridApiClientOptions,
    ) {
        this._now = _opts.now ?? (() => Date.now());
    }

    /** 玩法看到的是本機存檔版本；A 級版本號另由 remote.view 提供 */
    public get view(): ApiReadModel {
        return this._local.view;
    }

    public subscribe(evt: string, handler: (e: ApiEvent) => void): Unsubscribe {
        const a = this._local.subscribe(evt, handler);
        const b = this._remote.subscribe(evt, handler);
        return () => { a(); b(); };
    }

    public cmd<T = unknown>(name: string, args: unknown, opts?: ApiCmdOptions): Promise<ApiResult<T>> {
        if (this._opts.requiresIssuedSeed?.(name, args) && !(this._opts.hasIssuedSeed?.() ?? false)) {
            return Promise.resolve(this._offline<T>(name, '這個擲骰要用伺服器發的種子，請先連線'));
        }
        if (tierOf(name, args, this._opts.tierContext) === 'A') {
            if (!this._opts.isOnline()) return Promise.resolve(this._offline<T>(name, '這個操作要連線才能用'));
            return this._remote.cmd<T>(name, args, opts);
        }
        return this._local.cmd<T>(name, args, opts);
    }

    public query<T = unknown>(name: string, args?: unknown): Promise<ApiResult<T>> {
        if (tierOf(name, args ?? {}, this._opts.tierContext) === 'A') {
            if (!this._opts.isOnline()) return Promise.resolve(this._offline<T>(name, '這個查詢要連線才能用'));
            return this._remote.query<T>(name, args);
        }
        return this._local.query<T>(name, args);
    }

    /** 把本機存檔備份到雲端（A 級欄位由 RemoteApiAdapter 先拿掉） */
    public backupToCloud(snapshot: unknown, opts?: ApiCmdOptions): Promise<ApiResult<SaveFullResponse>> {
        if (!this._opts.isOnline()) return Promise.resolve(this._offline<SaveFullResponse>('save.full', '備份要連線'));
        return this._remote.cmd<SaveFullResponse>('save.full', { snapshot }, opts);
    }

    /** 從雲端拿最新存檔與 A 級權威值（換裝置、重裝） */
    public pullFromCloud(): Promise<ApiResult<SavePullResponse>> {
        if (!this._opts.isOnline()) return Promise.resolve(this._offline<SavePullResponse>('save.pull', '下載存檔要連線'));
        return this._remote.cmd<SavePullResponse>('save.pull', {});
    }

    private _offline<T>(name: string, message: string): ApiResult<T> {
        const reqId = `h_${name}_${++this._seq}`;
        return buildFail(reqId, API_ERRORS.ONLINE_ONLY, message, this._now(), this._local.view.saveRev) as ApiResult<T>;
    }
}
