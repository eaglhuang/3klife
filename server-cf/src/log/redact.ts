/**
 * 日誌與錯誤回報去敏（doc_spec_1620 SRV-12 第 3 章，TC-SRV-PRIV-04）。
 *
 * 日誌與回給客戶端的錯誤訊息都不得含：JWT、更新權杖、收據原文（purchaseToken、signedTransaction、綠界回呼欄位）、
 * 記憶原文（memory、lines）。去敏後才能寫 console 或放進回應。
 */
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
/** 這些欄位名稱的值一律遮掉（不分大小寫） */
const SECRET_KEYS = new Set(
    [
        'accesstoken',
        'refreshtoken',
        'authorization',
        'cookie',
        'set-cookie',
        'idtoken',
        'credential',
        'receipt',
        'purchasetoken',
        'signedtransaction',
        'signedpayload',
        'checkmacvalue',
        'memory',
        'memorytext',
        'memories',
        'lines',
        'personallines',
        'password',
        'token',
    ].map(k => k.toLowerCase()),
);

export const REDACTED = '[redacted]';

export function redactText(text: string): string {
    return text.replace(BEARER_RE, `Bearer ${REDACTED}`).replace(JWT_RE, REDACTED).replace(/\brt=[^;\s]+/g, `rt=${REDACTED}`);
}

export function redact(value: unknown, depth = 0): unknown {
    if (depth > 6) return REDACTED;
    if (typeof value === 'string') return redactText(value);
    if (Array.isArray(value)) return value.map(v => redact(v, depth + 1));
    if (value instanceof Error) return { name: value.name, message: redactText(value.message) };
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            out[k] = SECRET_KEYS.has(k.toLowerCase()) ? REDACTED : redact(v, depth + 1);
        }
        return out;
    }
    return value;
}

export type LogLevel = 'info' | 'warn' | 'error';

/** 唯一的日誌出口：一行 JSON，先去敏 */
export function safeLog(level: LogLevel, event: string, data: Record<string, unknown> = {}): void {
    const line = JSON.stringify({ level, event, ...(redact(data) as Record<string, unknown>) });
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
}
