// @spec-source → 伺服器 API 端點與命令封包規格書 (doc_spec_1614) §2 共通規則、§8 RemoteApiAdapter 行為；PROG-2-11667
/**
 * HttpTransport — 客戶端打 Worker 的最小 HTTP 包裝（不 import cc，fetch 由外部注入，測試可換成直接呼叫 Worker）。
 *
 * 只處理傳輸層：網址、標頭（JWT、X-Platform、X-Client-Version、X-Config-Ver）、10 秒逾時、解 JSON、Retry-After。
 * 重試、換權杖由 RemoteApiAdapter 決定。
 *
 * Unity 對照：像包一層 UnityWebRequest 的 HttpClient，回傳統一的結果物件，不在這層丟例外。
 */
import type { ServerClock } from './ServerClock';
import type { ServerPlatform } from '../../../shared/api/ServerProtocol';

/** fetch 的最小子集（瀏覽器、原生 WebView、Node、Workers 都相容） */
export type FetchLike = (url: string, init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    credentials?: 'include' | 'omit' | 'same-origin';
}) => Promise<{ status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;

export interface HttpTransportOptions {
    /** 例：https://api.example.com（不含 /api/v1） */
    baseUrl: string;
    fetch: FetchLike;
    platform: ServerPlatform;
    clientVersion: string;
    configVer?: () => string;
    /** 單次請求逾時，預設 10 秒（SRV-06 第 2 章） */
    timeoutMs?: number;
    /** 每個回應的 serverTime 交給它記時間差（PROG-2-11670，doc_spec_1609 §6） */
    serverClock?: ServerClock;
}

export type TransportResult =
    | { kind: 'http'; status: number; body: unknown; retryAfterMs?: number }
    | { kind: 'network'; message: string };

export const DEFAULT_TIMEOUT_MS = 10_000;

export class HttpTransport {
    public readonly platform: ServerPlatform;

    public constructor(private readonly _opts: HttpTransportOptions) {
        this.platform = _opts.platform;
    }

    public async post(path: string, body: unknown, accessToken?: string): Promise<TransportResult> {
        const headers: Record<string, string> = {
            'content-type': 'application/json; charset=utf-8',
            'x-platform': this._opts.platform,
            'x-client-version': this._opts.clientVersion,
        };
        if (this._opts.configVer) headers['x-config-ver'] = this._opts.configVer();
        if (accessToken) headers.authorization = `Bearer ${accessToken}`;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
        const timer = controller ? setTimeout(() => controller.abort(), this._opts.timeoutMs ?? DEFAULT_TIMEOUT_MS) : undefined;
        try {
            const res = await this._opts.fetch(this._opts.baseUrl.replace(/\/+$/, '') + path, {
                method: 'POST',
                headers,
                body: JSON.stringify(body),
                signal: controller?.signal,
                // Web 的更新權杖放在 HttpOnly cookie（SRV-06 第 5.1.1 節第 6 點），要讓瀏覽器帶上
                ...(this._opts.platform === 'web' ? { credentials: 'include' as const } : {}),
            });
            const text = await res.text();
            let parsed: unknown = null;
            try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
            const serverTime = (parsed as { serverTime?: unknown } | null)?.serverTime;
            if (this._opts.serverClock && typeof serverTime === 'number') this._opts.serverClock.observe(serverTime);
            const retryAfter = Number(res.headers.get('retry-after'));
            return {
                kind: 'http',
                status: res.status,
                body: parsed,
                ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {}),
            };
        } catch (error) {
            return { kind: 'network', message: error instanceof Error ? error.message : String(error) };
        } finally {
            if (timer !== undefined) clearTimeout(timer);
        }
    }
}
