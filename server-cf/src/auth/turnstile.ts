/**
 * Cloudflare Turnstile 人機驗證（Web 訪客建立帳號用）（doc_spec_1618 SRV-10 第 7 章、Q-SRV-101；PROG-2-12345）。
 *
 * - 預設關閉：`TURNSTILE_ENABLED` 未設或不是 true／1／on 就不驗。
 * - 密鑰 `TURNSTILE_SECRET_KEY` 只用 `wrangler secret put` 設定，程式碼與 wrangler.toml 都不放值。
 * - 開關打開卻沒有密鑰時不放行（回 unavailable → E104），避免以為有擋其實沒擋。
 * - 測試用假實作替換 `TurnstileVerifier`，不連外。
 *
 * Unity 對照：像在 PlayFab 註冊流程前面插一個 CAPTCHA 驗證服務；多數玩家用 Managed／Invisible 模式時不必點任何東西。
 */
export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Turnstile token 最長 2048 字元（Cloudflare 文件） */
export const TURNSTILE_TOKEN_MAX = 2048;

export type TurnstileResult = { ok: true } | { ok: false; reason: string; unavailable?: true };

export interface TurnstileVerifier {
    verify(token: string, remoteIp: string | undefined): Promise<TurnstileResult>;
}

export function turnstileEnabled(raw: string | undefined): boolean {
    const v = (raw ?? '').trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'on';
}

/** 呼叫 Cloudflare siteverify；token 單次有效、5 分鐘內過期，由前端 widget 產生 */
export class CloudflareTurnstileVerifier implements TurnstileVerifier {
    constructor(
        private readonly secret: string,
        private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    ) {}

    async verify(token: string, remoteIp: string | undefined): Promise<TurnstileResult> {
        if (!token || token.length > TURNSTILE_TOKEN_MAX) return { ok: false, reason: 'malformed' };
        const form = new FormData();
        form.append('secret', this.secret);
        form.append('response', token);
        if (remoteIp) form.append('remoteip', remoteIp);
        let res: Response;
        try {
            res = await this.fetcher(TURNSTILE_SITEVERIFY_URL, { method: 'POST', body: form });
        } catch {
            return { ok: false, reason: 'siteverify-unreachable', unavailable: true };
        }
        if (!res.ok) return { ok: false, reason: `siteverify-${res.status}`, unavailable: true };
        let body: { success?: boolean; 'error-codes'?: string[] };
        try {
            body = (await res.json()) as typeof body;
        } catch {
            return { ok: false, reason: 'siteverify-bad-response', unavailable: true };
        }
        if (body.success === true) return { ok: true };
        return { ok: false, reason: body['error-codes']?.[0] ?? 'rejected' };
    }
}

/** 開關打開但沒設密鑰：一律回 unavailable，不放行 */
const NOT_CONFIGURED: TurnstileVerifier = {
    async verify() {
        return { ok: false, reason: 'not-configured', unavailable: true };
    },
};

/** 依環境變數決定要不要驗；關閉回 undefined。injected 是測試替身 */
export function turnstileFrom(
    env: { TURNSTILE_ENABLED?: string; TURNSTILE_SECRET_KEY?: string },
    injected?: TurnstileVerifier,
): TurnstileVerifier | undefined {
    if (!turnstileEnabled(env.TURNSTILE_ENABLED)) return undefined;
    if (injected) return injected;
    return env.TURNSTILE_SECRET_KEY ? new CloudflareTurnstileVerifier(env.TURNSTILE_SECRET_KEY) : NOT_CONFIGURED;
}
