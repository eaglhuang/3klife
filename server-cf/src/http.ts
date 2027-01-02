/**
 * HTTP 回應小工具（doc_spec_1614 SRV-06 第 2 章）：業務結果放 JSON 本體，HTTP 狀態只表示傳輸層。
 */
import { API_PROTOCOL_VERSION, type ApiFail, type ApiOk } from '../../assets/scripts/shared/api/ApiProtocol';
import { API_ERRORS, buildFail, type ApiErrorDef } from '../../assets/scripts/shared/api/ApiErrors';
import type { RateLimitedDetail } from './ratelimit/policies';

/** 5 MB（SRV-10 第 7 章、doc_spec_0656） */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;
/** gzip 請求解開後的上限（提案 1MB：第 1 年約 118KB，九個新欄位最壞約 51KB） */
export const MAX_INFLATED_BYTES = 1024 * 1024;

/** 解 gzip，累計超過 cap 就中止；格式壞回 'bad' */
export async function inflateCapped(buf: ArrayBuffer, cap: number): Promise<ArrayBuffer | 'too_large' | 'bad'> {
    try {
        const reader = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
        const parts: Uint8Array[] = [];
        let total = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > cap) {
                await reader.cancel();
                return 'too_large';
            }
            parts.push(value);
        }
        const out = new Uint8Array(total);
        let at = 0;
        for (const p of parts) { out.set(p, at); at += p.byteLength; }
        return out.buffer;
    } catch {
        return 'bad';
    }
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

/** 依錯誤碼決定 HTTP 狀態（SRV-06 第 2.1 節） */
export function httpStatusFor(code: string): number {
    switch (code) {
        case 'E001':
            return 400;
        case 'E007':
            return 413;
        case 'E008':
            return 429;
        case 'E104':
            return 503;
        case 'E790':
        case 'E791':
        case 'E792':
        case 'E797':
            return 401;
        default:
            return 200;
    }
}

export function fail(reqId: string, err: ApiErrorDef, message: string, now: number, headers: Record<string, string> = {}): Response {
    const body: ApiFail = buildFail(reqId, err, message, now);
    return json(body, httpStatusFor(err.code), headers);
}

export function ok<T>(reqId: string, result: T, now: number, saveRev = 0): Response {
    const body: ApiOk<T> = { v: API_PROTOCOL_VERSION, reqId, ok: true, saveRev, serverTime: now, result };
    return json(body);
}

/** 429＋E008（SRV-10 第 4.1 節）：Retry-After 為整數秒、無條件進位 */
export function rateLimited(reqId: string, detail: RateLimitedDetail, now: number): Response {
    const body = { ...buildFail(reqId, API_ERRORS.RATE_LIMITED, '請求太頻繁，請稍後再試', now), detail };
    return json(body, 429, { 'retry-after': String(Math.max(1, Math.ceil(detail.retryAfterMs / 1000))) });
}

/** 先看 Content-Length，再以實際讀到的位元組數為準（E007／413） */
export async function readJsonBody(req: Request): Promise<{ ok: true; body: unknown } | { ok: false; code: 'E001' | 'E007' }> {
    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > MAX_BODY_BYTES) return { ok: false, code: 'E007' };
    let buf = await req.arrayBuffer();
    if (buf.byteLength > MAX_BODY_BYTES) return { ok: false, code: 'E007' };
    // 壓縮上傳（帳號找回第 1 步，總PM 2027-01-02）：邊解邊數，解開後超過上限就停
    if ((req.headers.get('content-encoding') ?? '').toLowerCase() === 'gzip') {
        const inflated = await inflateCapped(buf, MAX_INFLATED_BYTES);
        if (inflated === 'too_large') return { ok: false, code: 'E007' };
        if (inflated === 'bad') return { ok: false, code: 'E001' };
        buf = inflated;
    }
    if (buf.byteLength === 0) return { ok: true, body: {} };
    try {
        return { ok: true, body: JSON.parse(new TextDecoder().decode(buf)) };
    } catch {
        return { ok: false, code: 'E001' };
    }
}

export function reqIdOf(body: unknown): string {
    const r = (body as { reqId?: unknown } | null)?.reqId;
    return typeof r === 'string' && r.length <= 128 ? r : '';
}

export { API_ERRORS, API_PROTOCOL_VERSION };
