/**
 * 存取權杖（JWT，HS256，Web Crypto）（doc_spec_1614 SRV-06 第 5.1 節，PROG-2-11666）。
 * 金鑰只在 Worker secret（JWT_SIGNING_KEY／_PREV），客戶端沒有任何 HMAC 金鑰（TC-SRV-AUTH-08）。
 */
import type { AccessClaims } from '../../../assets/scripts/shared/api/ServerProtocol';

/** 存取權杖 15 分鐘（Q-SRV-60） */
export const ACCESS_TTL_MS = 15 * 60 * 1000;

export interface SigningKey {
    /** 金鑰版本，寫進 claims.kv */
    kv: number;
    secret: string;
}

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Uint8Array {
    const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const HEADER = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));

export async function signAccessToken(claims: AccessClaims, key: SigningKey): Promise<string> {
    const payload = b64url(enc.encode(JSON.stringify(claims)));
    const data = `${HEADER}.${payload}`;
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(key.secret), enc.encode(data)));
    return `${data}.${b64url(sig)}`;
}

export type VerifyResult = { ok: true; claims: AccessClaims } | { ok: false; code: 'E790' | 'E791' };

/**
 * 驗證存取權杖：簽章錯、格式錯、金鑰版本不認得 → E791；過期 → E790（客戶端自動 refresh 後重送）。
 */
export async function verifyAccessToken(token: string, keys: readonly SigningKey[], now: number): Promise<VerifyResult> {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== HEADER) return { ok: false, code: 'E791' };
    let claims: AccessClaims;
    try {
        claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as AccessClaims;
    } catch {
        return { ok: false, code: 'E791' };
    }
    if (!claims || typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || typeof claims.kv !== 'number') {
        return { ok: false, code: 'E791' };
    }
    const key = keys.find(k => k.kv === claims.kv);
    if (!key) return { ok: false, code: 'E791' };
    let sig: Uint8Array;
    try {
        sig = b64urlDecode(parts[2]);
    } catch {
        return { ok: false, code: 'E791' };
    }
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(key.secret), sig, enc.encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return { ok: false, code: 'E791' };
    if (now >= claims.exp * 1000) return { ok: false, code: 'E790' };
    return { ok: true, claims };
}

/** 從環境取金鑰：目前那把為 kv 1，換金鑰期間的上一把為 kv 0 */
export function signingKeysFrom(env: { JWT_SIGNING_KEY?: string; JWT_SIGNING_KEY_PREV?: string }): SigningKey[] {
    const keys: SigningKey[] = [];
    if (env.JWT_SIGNING_KEY) keys.push({ kv: 1, secret: env.JWT_SIGNING_KEY });
    if (env.JWT_SIGNING_KEY_PREV) keys.push({ kv: 0, secret: env.JWT_SIGNING_KEY_PREV });
    return keys;
}
