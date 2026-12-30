/**
 * 第三方身分驗證（auth/link 用）（doc_spec_1614 SRV-06 第 5.1.1 節）。
 * 測試用假實作替換 `IdentityVerifier`，不連外。
 */
import { b64urlDecode } from './jwt';

export type LinkProvider = 'google' | 'apple' | 'web';

export type IdentityResult = { ok: true; subject: string } | { ok: false; reason: string };

export interface IdentityVerifier {
    verify(provider: LinkProvider, credential: string, now: number): Promise<IdentityResult>;
}

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

interface Jwk extends JsonWebKey {
    kid?: string;
}

let googleKeys: { keys: Jwk[]; until: number } | undefined;

async function loadGoogleKeys(now: number, fetcher: typeof fetch): Promise<Jwk[]> {
    if (googleKeys && now < googleKeys.until) return googleKeys.keys;
    const res = await fetcher(GOOGLE_CERTS_URL);
    if (!res.ok) throw new Error(`google certs ${res.status}`);
    const body = (await res.json()) as { keys?: Jwk[] };
    googleKeys = { keys: body.keys ?? [], until: now + 60 * 60 * 1000 };
    return googleKeys.keys;
}

/**
 * Google ID token（RS256）驗證：簽章、iss、aud（GOOGLE_CLIENT_IDS）、exp。
 * 第一階段只開 Google；Apple 在第二階段、Web 第三方登入另定（Q-SRV-61），先回不支援。
 */
export class GoogleIdentityVerifier implements IdentityVerifier {
    constructor(
        private readonly clientIds: readonly string[],
        private readonly fetcher: typeof fetch = fetch,
    ) {}

    async verify(provider: LinkProvider, credential: string, now: number): Promise<IdentityResult> {
        if (provider !== 'google') return { ok: false, reason: 'provider-unsupported' };
        if (this.clientIds.length === 0) return { ok: false, reason: 'google-not-configured' };
        const parts = credential.split('.');
        if (parts.length !== 3) return { ok: false, reason: 'malformed' };
        let header: { alg?: string; kid?: string };
        let payload: { iss?: string; aud?: string; sub?: string; exp?: number };
        try {
            header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
            payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
        } catch {
            return { ok: false, reason: 'malformed' };
        }
        if (header.alg !== 'RS256' || !header.kid) return { ok: false, reason: 'alg' };
        const jwk = (await loadGoogleKeys(now, this.fetcher)).find(k => k.kid === header.kid);
        if (!jwk) return { ok: false, reason: 'kid' };
        const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        const valid = await crypto.subtle.verify(
            'RSASSA-PKCS1-v1_5',
            key,
            b64urlDecode(parts[2]),
            new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
        );
        if (!valid) return { ok: false, reason: 'signature' };
        if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss)) return { ok: false, reason: 'iss' };
        if (!payload.aud || !this.clientIds.includes(payload.aud)) return { ok: false, reason: 'aud' };
        if (typeof payload.exp !== 'number' || now >= payload.exp * 1000) return { ok: false, reason: 'exp' };
        if (typeof payload.sub !== 'string' || !payload.sub) return { ok: false, reason: 'sub' };
        return { ok: true, subject: payload.sub };
    }
}
